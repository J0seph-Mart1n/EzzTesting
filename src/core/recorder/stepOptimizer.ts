import type { LocatorBundle, RecordedStep } from '../types/ir';
import type { StepCaptureMeta } from '../types/messages';

const LABEL_SYNTHETIC_WINDOW_MS = 250;
const DBLCLICK_PRECEDING_WINDOW_MS = 500;
const DUPLICATE_CLICK_WINDOW_MS = 50;

function sameFrameChain(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Determines whether two steps target the same DOM element within the same frame.
 */
export function isSameLocatorTarget(
  a: LocatorBundle | undefined,
  b: LocatorBundle | undefined
): boolean {
  if (!a || !b) {
    return false;
  }
  if (!sameFrameChain(a.frameXPaths, b.frameXPaths)) {
    return false;
  }
  if (a.inShadowDom || b.inShadowDom) {
    return a.css === b.css;
  }
  return a.xpath === b.xpath || (a.css.length > 0 && a.css === b.css);
}

function isLabelStep(step: RecordedStep): boolean {
  if (step.type !== 'click' || !step.locators) {
    return false;
  }
  const xpath = step.locators.xpath.toLowerCase();
  const css = step.locators.css.toLowerCase();
  return (
    xpath.startsWith('//label') ||
    xpath.includes('/label[') ||
    xpath.endsWith('/label') ||
    css.startsWith('label') ||
    css.includes(' > label')
  );
}

function isInputLikeStep(step: RecordedStep): boolean {
  if (
    step.type === 'check' ||
    step.type === 'uncheck' ||
    step.type === 'fill' ||
    step.type === 'select'
  ) {
    return true;
  }
  if (step.type !== 'click' || !step.locators) {
    return false;
  }
  const xpath = step.locators.xpath.toLowerCase();
  const css = step.locators.css.toLowerCase();
  return (
    xpath.startsWith('//input') ||
    xpath.includes('/input') ||
    xpath.startsWith('//select') ||
    xpath.startsWith('//textarea') ||
    css.startsWith('input') ||
    css.includes(' > input') ||
    css.startsWith('#')
  );
}

function isLabelFollowedBySyntheticInput(
  prev: RecordedStep,
  next: RecordedStep,
  meta?: StepCaptureMeta
): boolean {
  if (!isLabelStep(prev) || !isInputLikeStep(next)) {
    return false;
  }

  if (
    prev.locators &&
    next.locators &&
    !sameFrameChain(prev.locators.frameXPaths, next.locators.frameXPaths)
  ) {
    return false;
  }

  const delta = Math.abs(next.timestamp - prev.timestamp);
  if (delta > LABEL_SYNTHETIC_WINDOW_MS) {
    return false;
  }

  // If explicit metadata links label[for] to input[id], confirm immediately
  if (meta?.labelFor && meta.targetId && meta.labelFor === meta.targetId) {
    return true;
  }

  return true;
}

/**
 * Pure step optimizer that collapses:
 * 1. Consecutive identical `navigate` steps
 * 2. Redundant `click` immediately before `fill`, `select`, `check`, or `uncheck` on the same element
 * 3. Consecutive `fill` steps on the same element (debounced typing merge)
 * 4. `<label>` click immediately followed by synthetic `<input>` click/check/uncheck/fill
 * 5. Rapid preceding `click` steps on the same element immediately before `dblclick`
 * 6. Accidental double-fired identical `click` events within 50ms
 *
 * Never mutates the input array.
 */
export function appendAndOptimizeStep(
  existingSteps: readonly RecordedStep[],
  nextStep: RecordedStep,
  meta?: StepCaptureMeta
): RecordedStep[] {
  const result = existingSteps.slice();
  const last = result[result.length - 1];

  if (!last) {
    result.push(nextStep);
    return result;
  }

  // 1. Consecutive identical navigate steps
  if (last.type === 'navigate' && nextStep.type === 'navigate' && last.url === nextStep.url) {
    return result;
  }

  // 1b. Consecutive scroll steps -> keep latest coordinates
  if (last.type === 'scroll' && nextStep.type === 'scroll') {
    result[result.length - 1] = {
      ...last,
      timestamp: nextStep.timestamp,
      scrollX: nextStep.scrollX,
      scrollY: nextStep.scrollY,
    };
    return result;
  }

  // 1c. Consecutive switchWindow to the same windowIndex -> deduplicate
  if (
    last.type === 'switchWindow' &&
    nextStep.type === 'switchWindow' &&
    last.windowIndex === nextStep.windowIndex
  ) {
    result[result.length - 1] = {
      ...last,
      timestamp: nextStep.timestamp,
      url: nextStep.url ?? last.url,
      windowTitle: nextStep.windowTitle ?? last.windowTitle,
    };
    return result;
  }

  // 1d. Redundant navigate immediately after openNewTab, switchWindow, goBack, goForward, or reload to the same URL
  if (
    (last.type === 'openNewTab' ||
      last.type === 'switchWindow' ||
      last.type === 'goBack' ||
      last.type === 'goForward' ||
      last.type === 'reload') &&
    nextStep.type === 'navigate' &&
    last.url &&
    nextStep.url &&
    last.url === nextStep.url
  ) {
    return result;
  }

  // 1e. Collapse duplicate goBack/goForward/reload fired within 500ms for the same URL
  if (
    (last.type === 'goBack' || last.type === 'goForward' || last.type === 'reload') &&
    nextStep.type === last.type &&
    last.url === nextStep.url &&
    Math.abs(nextStep.timestamp - last.timestamp) <= 500
  ) {
    return result;
  }

  // 2. Redundant click before fill / select / check / uncheck on same target
  if (
    last.type === 'click' &&
    (nextStep.type === 'fill' ||
      nextStep.type === 'select' ||
      nextStep.type === 'check' ||
      nextStep.type === 'uncheck') &&
    isSameLocatorTarget(last.locators, nextStep.locators)
  ) {
    result[result.length - 1] = nextStep;
    return result;
  }

  // 3. Consecutive fills on the same target -> merge into one fill with latest value
  if (
    last.type === 'fill' &&
    nextStep.type === 'fill' &&
    isSameLocatorTarget(last.locators, nextStep.locators)
  ) {
    result[result.length - 1] = {
      ...last,
      timestamp: nextStep.timestamp,
      value: nextStep.value,
      isSensitive: last.isSensitive || nextStep.isSensitive,
      locators: nextStep.locators ?? last.locators,
    };
    return result;
  }

  // 4. <label> click + synthetic <input> click/check/uncheck/fill
  if (isLabelFollowedBySyntheticInput(last, nextStep, meta)) {
    result[result.length - 1] = nextStep;
    return result;
  }

  // 5. Collapse preceding clicks before dblclick on the same element
  if (nextStep.type === 'dblclick') {
    while (result.length > 0) {
      const tail = result[result.length - 1];
      if (
        tail &&
        tail.type === 'click' &&
        isSameLocatorTarget(tail.locators, nextStep.locators) &&
        Math.abs(nextStep.timestamp - tail.timestamp) <= DBLCLICK_PRECEDING_WINDOW_MS
      ) {
        result.pop();
      } else {
        break;
      }
    }
    result.push(nextStep);
    return result;
  }

  // 6. Collapse duplicate synthetic click on exact same element within 50ms
  if (
    last.type === 'click' &&
    nextStep.type === 'click' &&
    isSameLocatorTarget(last.locators, nextStep.locators) &&
    Math.abs(nextStep.timestamp - last.timestamp) <= DUPLICATE_CLICK_WINDOW_MS
  ) {
    return result;
  }

  result.push(nextStep);
  return result;
}

/**
 * Optimizes an entire array of recorded steps in order without mutating the input array.
 */
export function optimizeSteps(steps: readonly RecordedStep[]): RecordedStep[] {
  let optimized: RecordedStep[] = [];
  for (const step of steps) {
    optimized = appendAndOptimizeStep(optimized, step);
  }
  return optimized;
}
