import type { LocatorBundle, RecordedStep, TargetFramework } from '../../types/ir';
import { toJavaPascalCase, toPythonIdentifier } from '../../../utils/stringEscape';

export type ProjectLayer =
  | 'gherkin'
  | 'workflow'
  | 'actions'
  | 'locators'
  | 'config'
  | 'docs';

export type FileLanguage =
  | 'gherkin'
  | 'robot'
  | 'python'
  | 'typescript'
  | 'java'
  | 'json'
  | 'xml'
  | 'markdown'
  | 'text';

export interface GeneratedProjectFile {
  path: string;
  content: string;
  layer: ProjectLayer;
  language: FileLanguage;
  description: string;
}

export interface GeneratedProjectBundle {
  rootDir: string;
  framework: TargetFramework;
  files: GeneratedProjectFile[];
}

export interface LocatorSymbol {
  /** SCREAMING_SNAKE_CASE constant name, e.g. EMAIL_INPUT */
  constName: string;
  /** snake_case slug, e.g. email_input */
  snakeName: string;
  /** PascalCase name, e.g. EmailInput */
  pascalName: string;
  /** Human-readable label, e.g. Email Input */
  humanName: string;
  /** Full locator metadata */
  locators: LocatorBundle;
  preferredStrategy?: 'xpath' | 'css' | 'aria';
}

export type GherkinKeyword = 'Given' | 'When' | 'Then' | 'And';

export interface SemanticStep {
  index: number;
  step: RecordedStep;
  pageSlug: string;
  pageHuman: string;
  locator?: LocatorSymbol;
  /** Atomic Layer 2a action name in human title case, e.g. "Fill Email Input" */
  actionHuman: string;
  /** Atomic Layer 2a snake_case method name, e.g. "fill_email_input" */
  actionSnake: string;
  /** Atomic Layer 2a camelCase method name, e.g. "fillEmailInput" */
  actionCamel: string;
  /** Top-level Gherkin keyword */
  gherkinKeyword: GherkinKeyword;
  /** Business-readable Gherkin step sentence (without the Given/When/Then prefix) */
  gherkinSentence: string;
  /** Workflow Layer 2b snake_case method name */
  workflowSnake: string;
  /** Workflow Layer 2b camelCase method name */
  workflowCamel: string;
}

export interface PageModel {
  slug: string;
  pascalName: string;
  humanName: string;
  url?: string;
  locators: LocatorSymbol[];
  steps: SemanticStep[];
}

export interface SemanticProjectModel {
  testName: string;
  flowSlug: string;
  flowPascal: string;
  baseUrl: string;
  hasSensitive: boolean;
  pages: PageModel[];
  steps: SemanticStep[];
}

function toTitleWords(raw: string): string[] {
  return raw
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function toHumanTitle(raw: string, fallback: string): string {
  const words = toTitleWords(raw);
  if (words.length === 0) {
    return fallback;
  }
  return words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

function toCamelCase(raw: string, fallback: string): string {
  const pascal = toJavaPascalCase(raw, fallback);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

function derivePageIdentity(url: string | undefined): {
  slug: string;
  pascalName: string;
  humanName: string;
} {
  if (!url) {
    return { slug: 'main_page', pascalName: 'MainPage', humanName: 'Main Page' };
  }
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname
      .split('/')
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !/^\d+$/.test(s));
    const meaningful = segments.slice(-2).join('_');
    if (meaningful) {
      const baseSlug = toPythonIdentifier(meaningful, 'home');
      const slug = baseSlug.endsWith('_page') ? baseSlug : `${baseSlug}_page`;
      const pascalName = toJavaPascalCase(slug, 'HomePage');
      const humanName = toHumanTitle(slug, 'Home Page');
      return { slug, pascalName, humanName };
    }
    return { slug: 'home_page', pascalName: 'HomePage', humanName: 'Home Page' };
  } catch {
    return { slug: 'main_page', pascalName: 'MainPage', humanName: 'Main Page' };
  }
}

function extractElementHintFromLocators(loc: LocatorBundle): {
  tag: string;
  label: string;
} {
  const xpath = loc.xpath;
  const tagMatch = /\/\/([a-zA-Z][a-zA-Z0-9_-]*)/.exec(xpath);
  const tag = (tagMatch?.[1] ?? 'element').toLowerCase();

  // 1. Prefer ARIA accessible name if present
  if (loc.aria) {
    const ariaNameMatch = /name="([^"]+)"/.exec(loc.aria);
    if (ariaNameMatch?.[1]) {
      return { tag, label: ariaNameMatch[1] };
    }
  }

  // 2. Attribute value from XPath (@data-testid, @id, @name, @aria-label, @placeholder, @title)
  const attrMatch = /@[a-zA-Z0-9_-]+=['"]([^'"]+)['"]/.exec(xpath);
  if (attrMatch?.[1]) {
    return { tag, label: attrMatch[1] };
  }

  // 3. Normalized text from XPath
  const textMatch = /normalize-space\(\)=['"]([^'"]+)['"]/.exec(xpath);
  if (textMatch?.[1]) {
    return { tag, label: textMatch[1] };
  }

  // 4. CSS attribute or ID hint
  const cssAttrMatch = /\[[a-zA-Z0-9_-]+="([^"]+)"\]/.exec(loc.css);
  if (cssAttrMatch?.[1]) {
    return { tag, label: cssAttrMatch[1] };
  }

  const cssIdMatch = /#([a-zA-Z0-9_-]+)/.exec(loc.css);
  if (cssIdMatch?.[1]) {
    return { tag, label: cssIdMatch[1] };
  }

  return { tag, label: tag };
}

function tagSuffixForName(tag: string): string {
  switch (tag) {
    case 'button':
      return 'button';
    case 'a':
      return 'link';
    case 'input':
    case 'textarea':
      return 'field';
    case 'select':
      return 'dropdown';
    case 'iframe':
      return 'frame';
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6':
      return 'heading';
    default:
      return 'element';
  }
}

function buildLocatorKey(loc: LocatorBundle, preferredStrategy?: string): string {
  return JSON.stringify([
    loc.xpath,
    loc.css,
    loc.aria ?? '',
    loc.inShadowDom,
    loc.frameXPaths,
    preferredStrategy ?? '',
  ]);
}

function buildActionNames(step: RecordedStep, locator?: LocatorSymbol): {
  actionHuman: string;
  actionSnake: string;
  actionCamel: string;
} {
  const targetHuman = locator?.humanName ?? 'Page';
  let verb: string;

  switch (step.type) {
    case 'navigate':
      verb = 'Open';
      break;
    case 'goBack':
      verb = 'Navigate Back On';
      break;
    case 'goForward':
      verb = 'Navigate Forward On';
      break;
    case 'reload':
      verb = 'Refresh';
      break;
    case 'click':
      verb = 'Click';
      break;
    case 'dblclick':
      verb = 'Double Click';
      break;
    case 'fill':
      verb = step.isSensitive ? 'Enter Secret Into' : 'Enter';
      break;
    case 'select':
      verb = 'Select Option In';
      break;
    case 'check':
      verb = 'Check';
      break;
    case 'uncheck':
      verb = 'Uncheck';
      break;
    case 'press':
      verb = `Press ${toHumanTitle(step.key ?? 'Enter', 'Enter')} On`;
      break;
    case 'scroll':
      verb = 'Scroll';
      break;
    case 'screenshot':
      verb = 'Capture Screenshot Of';
      break;
    case 'openNewTab':
      verb = 'Open New Tab On';
      break;
    case 'switchWindow':
      verb = 'Switch Window On';
      break;
    case 'closeWindow':
      verb = 'Close Window On';
      break;
    case 'assertVisible':
      verb = 'Verify Visible';
      break;
    case 'assertText':
      verb = 'Verify Text Of';
      break;
    case 'assertValue':
      verb = 'Verify Value Of';
      break;
  }

  const actionHuman = `${verb} ${targetHuman}`.trim();
  const actionSnake = toPythonIdentifier(actionHuman, 'perform_action');
  const actionCamel = toCamelCase(actionHuman, 'performAction');
  return { actionHuman, actionSnake, actionCamel };
}

function buildGherkinSentence(
  step: RecordedStep,
  pageHuman: string,
  locator?: LocatorSymbol
): string {
  const target = locator?.humanName ?? pageHuman;
  const safeGherkinText = (v: string): string =>
    v.replace(/[\r\n]+/g, ' ').replace(/"/g, "'").trim();

  switch (step.type) {
    case 'navigate':
      return `the user opens "${safeGherkinText(step.url ?? 'about:blank')}"`;
    case 'goBack':
      return 'the user navigates back in browser history';
    case 'goForward':
      return 'the user navigates forward in browser history';
    case 'reload':
      return 'the user refreshes the current page';
    case 'click':
      return `the user clicks "${target}" on ${pageHuman}`;
    case 'dblclick':
      return `the user double clicks "${target}" on ${pageHuman}`;
    case 'fill':
      if (step.isSensitive) {
        return `the user enters the configured password into "${target}" on ${pageHuman}`;
      }
      return `the user enters "${safeGherkinText(step.value ?? '')}" into "${target}" on ${pageHuman}`;
    case 'select':
      return `the user selects "${safeGherkinText(step.value ?? '')}" from "${target}" on ${pageHuman}`;
    case 'check':
      return `the user checks "${target}" on ${pageHuman}`;
    case 'uncheck':
      return `the user unchecks "${target}" on ${pageHuman}`;
    case 'press':
      return `the user presses "${safeGherkinText(step.key ?? 'Enter')}" on "${target}" in ${pageHuman}`;
    case 'scroll': {
      const x = Math.round(step.scrollX ?? 0);
      const y = Math.round(step.scrollY ?? 0);
      return `the user scrolls to position (${x}, ${y}) on ${pageHuman}`;
    }
    case 'screenshot': {
      const filename = safeGherkinText(step.value?.trim() || 'screenshot.png');
      return `a screenshot is captured as "${filename}"`;
    }
    case 'openNewTab':
      return `the user opens a new tab to "${safeGherkinText(step.url ?? 'about:blank')}"`;
    case 'switchWindow': {
      const num = Math.max(0, Math.round(step.windowIndex ?? 0)) + 1;
      return `the user switches to browser window ${num}`;
    }
    case 'closeWindow': {
      const num = Math.max(0, Math.round(step.windowIndex ?? 0)) + 1;
      return `the user closes browser window ${num}`;
    }
    case 'assertVisible':
      return `"${target}" should be visible on ${pageHuman}`;
    case 'assertText':
      return `"${target}" should display text "${safeGherkinText(step.value ?? '')}" on ${pageHuman}`;
    case 'assertValue':
      if (step.isSensitive) {
        return `"${target}" should contain the configured password on ${pageHuman}`;
      }
      return `"${target}" should have value "${safeGherkinText(step.value ?? '')}" on ${pageHuman}`;
  }
}

/**
 * Analyzes a flat RecordedStep[] IR array into a structured 3-layer semantic project model:
 * - Pages (grouped by navigation boundaries)
 * - Deduplicated LocatorSymbols per page (Layer 3)
 * - Atomic Page Actions (Layer 2a)
 * - Business Workflows & Gherkin Scenarios (Layer 2b & Layer 1)
 */
export function buildSemanticProjectModel(
  steps: readonly RecordedStep[],
  testNameInput: string
): SemanticProjectModel {
  const testName = testNameInput.trim() || 'Recorded Test Flow';
  const flowSlug = toPythonIdentifier(testName, 'recorded_test_flow');
  const flowPascal = toJavaPascalCase(testName, 'RecordedTestFlow');
  const firstNav = steps.find((s) => s.type === 'navigate' && s.url);
  const baseUrl = firstNav?.url ?? 'https://example.com';
  const hasSensitive = steps.some((s) => Boolean(s.isSensitive));

  const pageMap = new Map<string, PageModel>();
  const pageLocatorKeyMap = new Map<string, Map<string, LocatorSymbol>>();
  const pageConstNameCount = new Map<string, Map<string, number>>();

  const getOrCreatePage = (url: string | undefined): PageModel => {
    const identity = derivePageIdentity(url);
    let page = pageMap.get(identity.slug);
    if (!page) {
      page = {
        slug: identity.slug,
        pascalName: identity.pascalName,
        humanName: identity.humanName,
        url,
        locators: [],
        steps: [],
      };
      pageMap.set(identity.slug, page);
      pageLocatorKeyMap.set(identity.slug, new Map());
      pageConstNameCount.set(identity.slug, new Map());
    } else if (!page.url && url) {
      page.url = url;
    }
    return page;
  };

  const registerLocator = (
    page: PageModel,
    locators: LocatorBundle,
    preferredStrategy?: 'xpath' | 'css' | 'aria'
  ): LocatorSymbol => {
    let keyMap = pageLocatorKeyMap.get(page.slug);
    if (!keyMap) {
      keyMap = new Map();
      pageLocatorKeyMap.set(page.slug, keyMap);
    }
    const key = buildLocatorKey(locators, preferredStrategy);
    const existing = keyMap.get(key);
    if (existing) {
      return existing;
    }

    const hint = extractElementHintFromLocators(locators);
    const baseWords = toTitleWords(hint.label).slice(0, 4);
    const suffix = tagSuffixForName(hint.tag);
    const lastWord = baseWords[baseWords.length - 1]?.toLowerCase() ?? '';
    const words =
      baseWords.length === 0
        ? [suffix]
        : lastWord === suffix ||
            lastWord === 'btn' ||
            lastWord === 'input' ||
            lastWord === 'field' ||
            lastWord === 'link' ||
            lastWord === 'select'
          ? baseWords
          : [...baseWords, suffix];

    const rawBaseConst = toPythonIdentifier(words.join('_'), 'target_element').toUpperCase();
    let countMap = pageConstNameCount.get(page.slug);
    if (!countMap) {
      countMap = new Map();
      pageConstNameCount.set(page.slug, countMap);
    }
    const prevCount = countMap.get(rawBaseConst) ?? 0;
    countMap.set(rawBaseConst, prevCount + 1);

    const constName = prevCount === 0 ? rawBaseConst : `${rawBaseConst}_${prevCount + 1}`;
    const snakeName = constName.toLowerCase();
    const pascalName = toJavaPascalCase(snakeName, 'TargetElement');
    const humanName = toHumanTitle(snakeName, 'Target Element');

    const symbol: LocatorSymbol = {
      constName,
      snakeName,
      pascalName,
      humanName,
      locators,
      preferredStrategy,
    };

    keyMap.set(key, symbol);
    page.locators.push(symbol);
    return symbol;
  };

  let currentPage = getOrCreatePage(firstNav?.url);
  const semanticSteps: SemanticStep[] = [];
  let lastPrimaryKeyword: 'Given' | 'When' | 'Then' | null = null;

  steps.forEach((step, idx) => {
    if (
      step.type === 'navigate' ||
      step.type === 'openNewTab' ||
      ((step.type === 'switchWindow' || step.type === 'goBack' || step.type === 'goForward') &&
        step.url)
    ) {
      currentPage = getOrCreatePage(step.url);
    }

    const locator = step.locators
      ? registerLocator(currentPage, step.locators, step.preferredStrategy)
      : undefined;

    const { actionHuman, actionSnake, actionCamel } = buildActionNames(step, locator);
    const gherkinSentence = buildGherkinSentence(step, currentPage.humanName, locator);

    let desiredPrimary: 'Given' | 'When' | 'Then';
    if (step.type === 'navigate' && idx === 0) {
      desiredPrimary = 'Given';
    } else if (
      step.type === 'assertVisible' ||
      step.type === 'assertText' ||
      step.type === 'assertValue'
    ) {
      desiredPrimary = 'Then';
    } else {
      desiredPrimary = 'When';
    }

    const gherkinKeyword: GherkinKeyword =
      lastPrimaryKeyword === desiredPrimary ? 'And' : desiredPrimary;
    lastPrimaryKeyword = desiredPrimary;

    const workflowSnake = toPythonIdentifier(
      `step_${idx + 1}_${actionSnake}`,
      `step_${idx + 1}`
    );
    const workflowCamel = toCamelCase(`step_${idx + 1}_${actionSnake}`, `step${idx + 1}`);

    const semanticStep: SemanticStep = {
      index: idx,
      step,
      pageSlug: currentPage.slug,
      pageHuman: currentPage.humanName,
      locator,
      actionHuman,
      actionSnake,
      actionCamel,
      gherkinKeyword,
      gherkinSentence,
      workflowSnake,
      workflowCamel,
    };

    currentPage.steps.push(semanticStep);
    semanticSteps.push(semanticStep);
  });

  // Ensure at least one page exists even when steps[] is empty
  if (pageMap.size === 0) {
    getOrCreatePage(baseUrl);
  }

  return {
    testName,
    flowSlug,
    flowPascal,
    baseUrl,
    hasSensitive,
    pages: Array.from(pageMap.values()),
    steps: semanticSteps,
  };
}
