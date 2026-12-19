import {
  escapeCssAttrValue,
  escapeCssIdent,
  normalizeSpace,
} from '../../utils/stringEscape';
import { isStableClass, isStableId, isDynamicValue } from './dynamicFilter';

const CSS_ATTR_PRIORITY = [
  'data-testid',
  'data-test',
  'data-cy',
  'name',
  'aria-label',
  'placeholder',
  'title',
] as const;

export const SHADOW_DOM_WARNING =
  'Element is inside a Shadow DOM. Standard XPath cannot pierce Shadow Roots; using CSS selector fallback.';

export interface CssAriaResult {
  css: string;
  aria?: string;
  inShadowDom: boolean;
  shadowWarning?: string;
}

type QueryRoot = Document | ShadowRoot;

function isShadowRootNode(node: unknown): node is ShadowRoot {
  return (
    typeof ShadowRoot !== 'undefined' &&
    node instanceof ShadowRoot
  );
}

function isUniqueCssInRoot(selector: string, target: Element, root: QueryRoot): boolean {
  try {
    const matches = root.querySelectorAll(selector);
    return matches.length === 1 && matches.item(0) === target;
  } catch {
    return false;
  }
}

function buildElementCssSegment(element: Element): string {
  const tag = element.tagName.toLowerCase();

  for (const attr of ['data-testid', 'data-test', 'data-cy'] as const) {
    const val = element.getAttribute(attr)?.trim();
    if (val) {
      return `${tag}[${attr}="${escapeCssAttrValue(val)}"]`;
    }
  }

  const id = element.getAttribute('id');
  if (isStableId(id)) {
    return `#${escapeCssIdent(id)}`;
  }

  const name = element.getAttribute('name')?.trim();
  if (name && !isDynamicValue(name)) {
    return `${tag}[name="${escapeCssAttrValue(name)}"]`;
  }

  const stableClasses = Array.from(element.classList).filter((cls) => isStableClass(cls));
  if (stableClasses.length > 0) {
    const classPart = stableClasses
      .slice(0, 2)
      .map((cls) => `.${escapeCssIdent(cls)}`)
      .join('');
    return `${tag}${classPart}`;
  }

  return tag;
}

function getNthOfTypeIndex(element: Element): { index: number; total: number } {
  const parent = element.parentElement;
  if (!parent) {
    return { index: 1, total: 1 };
  }
  const tag = element.tagName.toLowerCase();
  let index = 0;
  let total = 0;
  for (let i = 0; i < parent.children.length; i += 1) {
    const child = parent.children.item(i);
    if (child && child.tagName.toLowerCase() === tag) {
      total += 1;
      if (child === element) {
        index = total;
      }
    }
  }
  return { index: index || 1, total: total || 1 };
}

/**
 * Generates a unique CSS selector for an element within its immediate Document or ShadowRoot.
 */
export function generateLocalCssSelector(element: Element, root: QueryRoot): string {
  const tag = element.tagName.toLowerCase();

  // 1. High-priority stable attributes
  for (const attr of CSS_ATTR_PRIORITY) {
    const raw = element.getAttribute(attr);
    const val = raw?.trim();
    if (!val || val.length > 120) {
      continue;
    }
    if (attr === 'name' && isDynamicValue(val)) {
      continue;
    }
    const candidate = `${tag}[${attr}="${escapeCssAttrValue(val)}"]`;
    if (isUniqueCssInRoot(candidate, element, root)) {
      return candidate;
    }
  }

  // 2. Stable ID
  const id = element.getAttribute('id');
  if (isStableId(id)) {
    const candidate = `#${escapeCssIdent(id)}`;
    if (isUniqueCssInRoot(candidate, element, root)) {
      return candidate;
    }
  }

  // 3. Tag + stable classes
  const stableClasses = Array.from(element.classList).filter((cls) => isStableClass(cls));
  if (stableClasses.length > 0) {
    const candidate = `${tag}${stableClasses
      .slice(0, 2)
      .map((cls) => `.${escapeCssIdent(cls)}`)
      .join('')}`;
    if (isUniqueCssInRoot(candidate, element, root)) {
      return candidate;
    }
  }

  // 4. Walk upward building minimal anchored CSS chain
  const parts: string[] = [];
  let current: Element | null = element;
  while (current && current.tagName.toLowerCase() !== 'html') {
    const baseSegment = buildElementCssSegment(current);
    const { index, total } = getNthOfTypeIndex(current);
    const segment =
      baseSegment.startsWith('#') || baseSegment.includes('[') || total <= 1
        ? baseSegment
        : `${baseSegment}:nth-of-type(${index})`;

    parts.unshift(segment);
    const candidate = parts.join(' > ');
    if (isUniqueCssInRoot(candidate, element, root)) {
      return candidate;
    }

    if (baseSegment.startsWith('#')) {
      break;
    }
    current = current.parentElement;
  }

  return parts.join(' > ') || tag;
}

/**
 * Detects whether an element resides inside any ShadowRoot using composedPath() or getRootNode().
 */
export function detectShadowDom(
  element: Element,
  composedPath?: readonly EventTarget[]
): boolean {
  if (composedPath && composedPath.some((node) => isShadowRootNode(node))) {
    return true;
  }
  return isShadowRootNode(element.getRootNode());
}

/**
 * Generates a CSS selector chain that pierces open Shadow Roots from outermost document
 * down to the target element (segments joined with ' >> ' for shadow hops).
 */
export function generatePiercedCssSelector(element: Element): string {
  const segments: string[] = [];
  let current: Element | null = element;

  while (current) {
    const rootNode = current.getRootNode();
    if (isShadowRootNode(rootNode)) {
      segments.unshift(generateLocalCssSelector(current, rootNode));
      current = rootNode.host;
    } else {
      const doc = rootNode instanceof Document ? rootNode : current.ownerDocument;
      segments.unshift(generateLocalCssSelector(current, doc));
      break;
    }
  }

  return segments.join(' >> ');
}

function getImplicitAriaRole(element: Element): string | undefined {
  const explicitRole = element.getAttribute('role')?.trim().toLowerCase();
  if (explicitRole) {
    return explicitRole;
  }

  const tag = element.tagName.toLowerCase();
  switch (tag) {
    case 'button':
    case 'summary':
      return 'button';
    case 'a':
      return element.hasAttribute('href') ? 'link' : undefined;
    case 'textarea':
      return 'textbox';
    case 'select':
      return 'combobox';
    case 'img':
      return element.getAttribute('alt') ? 'img' : undefined;
    case 'nav':
      return 'navigation';
    case 'main':
      return 'main';
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6':
      return 'heading';
    case 'input': {
      const type = (element.getAttribute('type') ?? 'text').toLowerCase();
      if (type === 'checkbox') return 'checkbox';
      if (type === 'radio') return 'radio';
      if (type === 'button' || type === 'submit' || type === 'reset') return 'button';
      if (type === 'search') return 'searchbox';
      if (type === 'number') return 'spinbutton';
      return 'textbox';
    }
    default:
      return undefined;
  }
}

function getAccessibleName(element: Element): string | undefined {
  const ariaLabel = element.getAttribute('aria-label')?.trim();
  if (ariaLabel) {
    return ariaLabel;
  }

  const labelledBy = element.getAttribute('aria-labelledby')?.trim();
  if (labelledBy) {
    const root = element.getRootNode();
    const lookupRoot =
      root instanceof Document || isShadowRootNode(root) ? root : element.ownerDocument;
    const labelText = labelledBy
      .split(/\s+/)
      .map((id) => lookupRoot.getElementById(id)?.textContent ?? '')
      .join(' ');
    const normalized = normalizeSpace(labelText);
    if (normalized) {
      return normalized;
    }
  }

  const id = element.getAttribute('id')?.trim();
  if (id) {
    const root = element.getRootNode();
    const lookupRoot =
      root instanceof Document || isShadowRootNode(root) ? root : element.ownerDocument;
    try {
      const labelEl = lookupRoot.querySelector(`label[for="${escapeCssAttrValue(id)}"]`);
      const labelText = normalizeSpace(labelEl?.textContent ?? '');
      if (labelText) {
        return labelText;
      }
    } catch {
      // ignore invalid selector edge cases
    }
  }

  const placeholder = element.getAttribute('placeholder')?.trim();
  if (placeholder) {
    return placeholder;
  }

  const title = element.getAttribute('title')?.trim();
  if (title) {
    return title;
  }

  const alt = element.getAttribute('alt')?.trim();
  if (alt) {
    return alt;
  }

  const tag = element.tagName.toLowerCase();
  if (tag === 'input') {
    const type = (element.getAttribute('type') ?? 'text').toLowerCase();
    if (type === 'submit' || type === 'button' || type === 'reset') {
      const value = element.getAttribute('value')?.trim();
      if (value) {
        return value;
      }
    }
    return undefined;
  }

  const text = normalizeSpace(element.textContent ?? '');
  if (text.length > 0 && text.length < 80) {
    return text;
  }

  return undefined;
}

/**
 * Generates an ARIA role locator string like `role=button[name="Sign In"]` when determinable.
 */
export function generateAriaLocator(element: Element): string | undefined {
  const role = getImplicitAriaRole(element);
  if (!role) {
    return undefined;
  }

  const name = getAccessibleName(element);
  if (!name) {
    return undefined;
  }

  const escapedName = name.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `role=${role}[name="${escapedName}"]`;
}

/**
 * Generates CSS selector fallback, ARIA locator, and Shadow DOM metadata.
 */
export function generateCssAndAria(
  element: Element,
  composedPath?: readonly EventTarget[]
): CssAriaResult {
  const inShadowDom = detectShadowDom(element, composedPath);
  const css = inShadowDom
    ? generatePiercedCssSelector(element)
    : generateLocalCssSelector(element, element.ownerDocument);
  const aria = generateAriaLocator(element);

  if (inShadowDom) {
    return {
      css,
      aria,
      inShadowDom: true,
      shadowWarning: SHADOW_DOM_WARNING,
    };
  }

  return {
    css,
    aria,
    inShadowDom: false,
  };
}
