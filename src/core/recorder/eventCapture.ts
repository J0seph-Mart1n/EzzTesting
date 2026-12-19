import {
  SENSITIVE_REDACTED_VALUE,
  type RecordedStep,
} from '../types/ir';
import type { StepCaptureMeta } from '../types/messages';
import { buildLocatorBundle } from '../locator/frameResolver';
import { normalizeSpace } from '../../utils/stringEscape';
import { HighlightOverlay, isRecorderUiTarget } from './highlightOverlay';

const INPUT_DEBOUNCE_MS = 400;
const SCROLL_DEBOUNCE_MS = 400;
const SCROLL_MIN_DELTA_PX = 40;
const SPECIAL_KEYS = new Set(['Enter', 'Escape', 'Tab']);
const NON_TEXT_INPUT_TYPES = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'file',
  'image',
  'hidden',
]);

interface PendingInputState {
  element: Element;
  value: string;
  isSensitive: boolean;
  composedPath: EventTarget[];
  timerId: ReturnType<typeof setTimeout>;
}

export type StepEmitter = (step: RecordedStep, meta?: StepCaptureMeta) => void;

function createStepId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `step_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function isSensitiveElement(element: Element): boolean {
  if (!(element instanceof HTMLInputElement)) {
    return false;
  }
  const type = element.type.toLowerCase();
  if (type === 'password') {
    return true;
  }
  const autocomplete = (element.getAttribute('autocomplete') ?? '').toLowerCase();
  return autocomplete === 'current-password' || autocomplete === 'new-password';
}

function isTextInputElement(element: Element): boolean {
  if (element instanceof HTMLTextAreaElement) {
    return true;
  }
  if (element instanceof HTMLInputElement) {
    return !NON_TEXT_INPUT_TYPES.has(element.type.toLowerCase());
  }
  return element instanceof HTMLElement && element.isContentEditable;
}

function readElementValue(element: Element): string {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    return element.value;
  }
  if (element instanceof HTMLSelectElement) {
    return element.value;
  }
  if (element instanceof HTMLElement && element.isContentEditable) {
    return element.textContent ?? '';
  }
  return '';
}

function resolveEventElement(event: Event): {
  element: Element | null;
  composedPath: EventTarget[];
} {
  const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
  for (const node of path) {
    if (isRecorderUiTarget(node)) {
      return { element: null, composedPath: path };
    }
  }

  for (const node of path) {
    if (node instanceof Element) {
      return { element: node, composedPath: path };
    }
  }

  if (event.target instanceof Element && !isRecorderUiTarget(event.target)) {
    return { element: event.target, composedPath: path };
  }

  return { element: null, composedPath: path };
}

/**
 * Walks up to the nearest interactive element within the same DOM root (does not cross ShadowRoot)
 * so clicking an icon or span inside a button records the button itself.
 */
function resolveClickableTarget(element: Element): Element {
  const interactive = element.closest(
    'button, a[href], [role="button"], [role="tab"], [role="menuitem"], label'
  );
  if (interactive && interactive.getRootNode() === element.getRootNode()) {
    return interactive;
  }
  return element;
}

export class EventCaptureEngine {
  private readonly emitStep: StepEmitter;
  private readonly overlay = new HighlightOverlay();

  private active = false;
  private assertMode = false;
  private pendingInput: PendingInputState | null = null;
  private pendingScrollTimer: ReturnType<typeof setTimeout> | null = null;
  private lastScrollX = 0;
  private lastScrollY = 0;
  private lastEmittedFillValues = new WeakMap<Element, string>();
  private hoverRafId: number | null = null;
  private lastHoverElement: Element | null = null;

  constructor(emitStep: StepEmitter) {
    this.emitStep = emitStep;
  }

  public start(assertMode: boolean): void {
    this.assertMode = assertMode;
    if (this.active) {
      return;
    }
    this.active = true;
    this.lastScrollX = Math.round(window.scrollX);
    this.lastScrollY = Math.round(window.scrollY);
    this.overlay.mount();

    document.addEventListener('click', this.onClick, { capture: true });
    document.addEventListener('dblclick', this.onDblClick, { capture: true });
    document.addEventListener('input', this.onInput, { capture: true });
    document.addEventListener('change', this.onChange, { capture: true });
    document.addEventListener('blur', this.onBlur, { capture: true });
    document.addEventListener('keydown', this.onKeyDown, { capture: true });
    document.addEventListener('mousemove', this.onMouseMove, { capture: true });
    window.addEventListener('scroll', this.onScroll, { capture: true, passive: true });
  }

  public setAssertMode(enabled: boolean): void {
    this.assertMode = enabled;
    if (this.lastHoverElement && this.active) {
      const bundle = buildLocatorBundle(this.lastHoverElement);
      const label = bundle.inShadowDom ? `[Shadow] ${bundle.css}` : bundle.xpath;
      this.overlay.update(this.lastHoverElement, label, this.assertMode);
    }
  }

  public stop(): void {
    this.flushPendingInput();
    this.flushPendingScroll();

    if (!this.active) {
      this.overlay.unmount();
      return;
    }

    this.active = false;
    document.removeEventListener('click', this.onClick, { capture: true });
    document.removeEventListener('dblclick', this.onDblClick, { capture: true });
    document.removeEventListener('input', this.onInput, { capture: true });
    document.removeEventListener('change', this.onChange, { capture: true });
    document.removeEventListener('blur', this.onBlur, { capture: true });
    document.removeEventListener('keydown', this.onKeyDown, { capture: true });
    document.removeEventListener('mousemove', this.onMouseMove, { capture: true });
    window.removeEventListener('scroll', this.onScroll, { capture: true });

    if (this.hoverRafId !== null) {
      cancelAnimationFrame(this.hoverRafId);
      this.hoverRafId = null;
    }
    this.lastHoverElement = null;
    this.overlay.unmount();
  }

  public flushPendingInput(): void {
    if (!this.pendingInput) {
      return;
    }
    const pending = this.pendingInput;
    clearTimeout(pending.timerId);
    this.pendingInput = null;

    this.emitFillStep(
      pending.element,
      pending.value,
      pending.isSensitive,
      pending.composedPath
    );
  }

  public flushPendingScroll(): void {
    if (this.pendingScrollTimer === null) {
      return;
    }
    clearTimeout(this.pendingScrollTimer);
    this.pendingScrollTimer = null;

    if (window !== window.top) {
      return;
    }

    const x = Math.round(window.scrollX);
    const y = Math.round(window.scrollY);
    const dx = Math.abs(x - this.lastScrollX);
    const dy = Math.abs(y - this.lastScrollY);

    if (dx < SCROLL_MIN_DELTA_PX && dy < SCROLL_MIN_DELTA_PX) {
      return;
    }

    this.lastScrollX = x;
    this.lastScrollY = y;
    this.emitStep({
      id: createStepId(),
      timestamp: Date.now(),
      type: 'scroll',
      scrollX: x,
      scrollY: y,
    });
  }

  private emitFillStep(
    element: Element,
    rawValue: string,
    isSensitive: boolean,
    composedPath: EventTarget[]
  ): void {
    const safeValue = isSensitive ? SENSITIVE_REDACTED_VALUE : rawValue;
    const prevValue = this.lastEmittedFillValues.get(element);
    if (!isSensitive && prevValue === safeValue) {
      return;
    }
    this.lastEmittedFillValues.set(element, safeValue);

    const locators = buildLocatorBundle(element, composedPath);
    const step: RecordedStep = {
      id: createStepId(),
      timestamp: Date.now(),
      type: 'fill',
      value: safeValue,
      isSensitive: isSensitive || undefined,
      locators,
    };

    this.emitStep(step, {
      targetTag: element.tagName.toLowerCase(),
      targetId: element.getAttribute('id') ?? undefined,
    });
  }

  private readonly onClick = (event: MouseEvent): void => {
    if (!this.active) {
      return;
    }
    const { element, composedPath } = resolveEventElement(event);
    if (!element) {
      return;
    }

    // Assertion Mode: intercept click without triggering underlying page actions
    if (this.assertMode) {
      event.preventDefault();
      event.stopImmediatePropagation();
      event.stopPropagation();

      this.flushPendingInput();

      const locators = buildLocatorBundle(element, composedPath);
      const sensitive = isSensitiveElement(element);

      if (
        !sensitive &&
        (element instanceof HTMLInputElement ||
          element instanceof HTMLTextAreaElement ||
          element instanceof HTMLSelectElement)
      ) {
        const val = readElementValue(element);
        if (val.length > 0 && element.type !== 'checkbox' && element.type !== 'radio') {
          this.emitStep({
            id: createStepId(),
            timestamp: Date.now(),
            type: 'assertValue',
            value: val,
            locators,
          });
          return;
        }
      }

      const text = normalizeSpace(element.textContent ?? '');
      if (text.length > 0 && text.length <= 120) {
        this.emitStep({
          id: createStepId(),
          timestamp: Date.now(),
          type: 'assertText',
          value: text,
          locators,
        });
        return;
      }

      this.emitStep({
        id: createStepId(),
        timestamp: Date.now(),
        type: 'assertVisible',
        locators,
      });
      return;
    }

    const target = resolveClickableTarget(element);

    // Flush pending input and scroll before click
    this.flushPendingScroll();
    if (this.pendingInput && this.pendingInput.element !== target) {
      this.flushPendingInput();
    }

    // Let native change handler capture <select>, <option>, checkbox, and radio cleanly
    const tag = target.tagName.toLowerCase();
    if (tag === 'select' || tag === 'option') {
      return;
    }
    if (
      target instanceof HTMLInputElement &&
      (target.type.toLowerCase() === 'checkbox' || target.type.toLowerCase() === 'radio')
    ) {
      return;
    }

    const locators = buildLocatorBundle(target, composedPath);
    const meta: StepCaptureMeta = {
      isLabelClick: tag === 'label',
      labelFor: tag === 'label' ? (target.getAttribute('for') ?? undefined) : undefined,
      targetTag: tag,
      targetId: target.getAttribute('id') ?? undefined,
    };

    this.emitStep(
      {
        id: createStepId(),
        timestamp: Date.now(),
        type: 'click',
        locators,
      },
      meta
    );
  };

  private readonly onDblClick = (event: MouseEvent): void => {
    if (!this.active) {
      return;
    }
    const { element, composedPath } = resolveEventElement(event);
    if (!element) {
      return;
    }

    if (this.assertMode) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    this.flushPendingInput();
    const target = resolveClickableTarget(element);
    const locators = buildLocatorBundle(target, composedPath);

    this.emitStep({
      id: createStepId(),
      timestamp: Date.now(),
      type: 'dblclick',
      locators,
    });
  };

  private readonly onInput = (event: Event): void => {
    if (!this.active || this.assertMode) {
      return;
    }
    const { element, composedPath } = resolveEventElement(event);
    if (!element || !isTextInputElement(element)) {
      return;
    }

    if (this.pendingInput && this.pendingInput.element !== element) {
      this.flushPendingInput();
    } else if (this.pendingInput) {
      clearTimeout(this.pendingInput.timerId);
    }

    const isSensitive = isSensitiveElement(element);
    const value = isSensitive ? SENSITIVE_REDACTED_VALUE : readElementValue(element);

    const timerId = setTimeout(() => {
      this.flushPendingInput();
    }, INPUT_DEBOUNCE_MS);

    this.pendingInput = {
      element,
      value,
      isSensitive,
      composedPath,
      timerId,
    };
  };

  private readonly onChange = (event: Event): void => {
    if (!this.active || this.assertMode) {
      return;
    }
    const { element, composedPath } = resolveEventElement(event);
    if (!element) {
      return;
    }

    if (element instanceof HTMLSelectElement) {
      this.flushPendingInput();
      const locators = buildLocatorBundle(element, composedPath);
      this.emitStep({
        id: createStepId(),
        timestamp: Date.now(),
        type: 'select',
        value: element.value,
        locators,
      });
      return;
    }

    if (element instanceof HTMLInputElement) {
      const type = element.type.toLowerCase();
      if (type === 'checkbox') {
        this.flushPendingInput();
        const locators = buildLocatorBundle(element, composedPath);
        this.emitStep(
          {
            id: createStepId(),
            timestamp: Date.now(),
            type: element.checked ? 'check' : 'uncheck',
            locators,
          },
          {
            targetTag: 'input',
            targetId: element.id || undefined,
          }
        );
        return;
      }

      if (type === 'radio' && element.checked) {
        this.flushPendingInput();
        const locators = buildLocatorBundle(element, composedPath);
        this.emitStep(
          {
            id: createStepId(),
            timestamp: Date.now(),
            type: 'check',
            locators,
          },
          {
            targetTag: 'input',
            targetId: element.id || undefined,
          }
        );
        return;
      }
    }

    if (isTextInputElement(element)) {
      if (this.pendingInput && this.pendingInput.element === element) {
        this.flushPendingInput();
      } else {
        const sensitive = isSensitiveElement(element);
        this.emitFillStep(
          element,
          sensitive ? SENSITIVE_REDACTED_VALUE : readElementValue(element),
          sensitive,
          composedPath
        );
      }
    }
  };

  private readonly onBlur = (event: FocusEvent): void => {
    if (!this.active || this.assertMode) {
      return;
    }
    const { element } = resolveEventElement(event);
    if (this.pendingInput && (!element || this.pendingInput.element === element)) {
      this.flushPendingInput();
    }
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (!this.active || this.assertMode) {
      return;
    }
    if (!SPECIAL_KEYS.has(event.key)) {
      return;
    }

    const { element, composedPath } = resolveEventElement(event);
    this.flushPendingInput();

    const locators = element ? buildLocatorBundle(element, composedPath) : undefined;
    this.emitStep({
      id: createStepId(),
      timestamp: Date.now(),
      type: 'press',
      key: event.key,
      locators,
    });
  };

  private readonly onMouseMove = (event: MouseEvent): void => {
    if (!this.active) {
      return;
    }
    const { element, composedPath } = resolveEventElement(event);
    if (!element) {
      return;
    }

    const target = this.assertMode ? element : resolveClickableTarget(element);
    if (target === this.lastHoverElement) {
      return;
    }
    this.lastHoverElement = target;

    if (this.hoverRafId !== null) {
      cancelAnimationFrame(this.hoverRafId);
    }

    this.hoverRafId = requestAnimationFrame(() => {
      this.hoverRafId = null;
      if (!this.active || !this.lastHoverElement) {
        return;
      }
      const bundle = buildLocatorBundle(this.lastHoverElement, composedPath);
      const label = bundle.inShadowDom ? `[Shadow] ${bundle.css}` : bundle.xpath;
      this.overlay.update(this.lastHoverElement, label, this.assertMode);
    });
  };

  private readonly onScroll = (): void => {
    if (!this.active) {
      return;
    }
    this.overlay.hide();
    this.lastHoverElement = null;

    if (this.assertMode || window !== window.top) {
      return;
    }

    if (this.pendingScrollTimer !== null) {
      clearTimeout(this.pendingScrollTimer);
    }

    this.pendingScrollTimer = setTimeout(() => {
      this.flushPendingScroll();
    }, SCROLL_DEBOUNCE_MS);
  };
}
