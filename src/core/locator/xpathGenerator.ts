import { escapeXPathLiteral, normalizeSpace } from '../../utils/stringEscape';
import { isStableId, isDynamicValue } from './dynamicFilter';

const TIER1_ATTRIBUTES = [
  'data-testid',
  'data-test',
  'data-cy',
  'id',
  'name',
  'aria-label',
  'placeholder',
  'title',
] as const;

const INTERACTIVE_TAGS = new Set(['button', 'a']);
const INTERACTIVE_ROLES = new Set(['button', 'tab', 'menuitem']);
const MAX_TEXT_LENGTH = 60;
const MAX_ATTR_LENGTH = 120;

const HTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';

/**
 * Formats an element tag name for XPath.
 * Uses local-name() for non-HTML namespaces (e.g. inline SVG) so document.evaluate matches reliably.
 */
function formatXPathTag(element: Element): string {
  const tag = element.tagName.toLowerCase();
  if (element.namespaceURI && element.namespaceURI !== HTML_NAMESPACE) {
    return `*[local-name()=${escapeXPathLiteral(element.localName)}]`;
  }
  return tag;
}

/**
 * Evaluates an XPath expression against a Document and returns the number of matching nodes.
 */
export function evaluateXPathCount(xpath: string, rootDoc: Document): number {
  try {
    const result = rootDoc.evaluate(
      xpath,
      rootDoc,
      null,
      XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
      null
    );
    return result.snapshotLength;
  } catch {
    return 0;
  }
}

/**
 * Validates that an XPath matches exactly 1 node in rootDoc and that node is the target element.
 */
export function isUniqueMatch(
  xpath: string,
  target: Element,
  rootDoc: Document
): boolean {
  try {
    const result = rootDoc.evaluate(
      xpath,
      rootDoc,
      null,
      XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
      null
    );
    return result.snapshotLength === 1 && result.snapshotItem(0) === target;
  } catch {
    return false;
  }
}

function getTier1AttributeValue(element: Element, attr: (typeof TIER1_ATTRIBUTES)[number]): string | null {
  const raw = element.getAttribute(attr);
  if (!raw) {
    return null;
  }
  const value = raw.trim();
  if (value.length === 0 || value.length > MAX_ATTR_LENGTH) {
    return null;
  }
  if (attr === 'id') {
    return isStableId(value) ? value : null;
  }
  if (attr === 'name' && isDynamicValue(value)) {
    return null;
  }
  return value;
}

function isInteractiveForText(element: Element): boolean {
  const tag = element.tagName.toLowerCase();
  if (INTERACTIVE_TAGS.has(tag)) {
    return true;
  }
  const role = element.getAttribute('role')?.trim().toLowerCase();
  return Boolean(role && INTERACTIVE_ROLES.has(role));
}

function getConciseText(element: Element): string | null {
  const normalized = normalizeSpace(element.textContent ?? '');
  if (normalized.length === 0 || normalized.length >= MAX_TEXT_LENGTH) {
    return null;
  }
  return normalized;
}

/**
 * Tier 1: Stable test/semantic attributes on the element itself.
 */
function tryTier1(element: Element, rootDoc: Document): string | null {
  const tag = formatXPathTag(element);

  for (const attr of TIER1_ATTRIBUTES) {
    const value = getTier1AttributeValue(element, attr);
    if (!value) {
      continue;
    }

    const candidate = `//${tag}[@${attr}=${escapeXPathLiteral(value)}]`;
    if (isUniqueMatch(candidate, element, rootDoc)) {
      return candidate;
    }

    // Disambiguate radio/checkbox/input sharing the same name via value or type
    if (attr === 'name') {
      const valAttr = element.getAttribute('value')?.trim();
      if (valAttr && valAttr.length > 0 && valAttr.length <= MAX_ATTR_LENGTH) {
        const withValue = `//${tag}[@name=${escapeXPathLiteral(value)} and @value=${escapeXPathLiteral(valAttr)}]`;
        if (isUniqueMatch(withValue, element, rootDoc)) {
          return withValue;
        }
      }
      const typeAttr = element.getAttribute('type')?.trim();
      if (typeAttr && typeAttr.length > 0) {
        const withType = `//${tag}[@name=${escapeXPathLiteral(value)} and @type=${escapeXPathLiteral(typeAttr)}]`;
        if (isUniqueMatch(withType, element, rootDoc)) {
          return withType;
        }
      }
    }
  }

  return null;
}

/**
 * Tier 2: Semantic tag + exact normalized text for interactive elements.
 */
function tryTier2(element: Element, rootDoc: Document): string | null {
  if (!isInteractiveForText(element)) {
    return null;
  }

  const text = getConciseText(element);
  if (!text) {
    return null;
  }

  const tag = formatXPathTag(element);
  const literal = escapeXPathLiteral(text);

  const primary = `//${tag}[normalize-space()=${literal}]`;
  if (isUniqueMatch(primary, element, rootDoc)) {
    return primary;
  }

  const role = element.getAttribute('role')?.trim().toLowerCase();
  if (role && INTERACTIVE_ROLES.has(role)) {
    const withRole = `//${tag}[@role=${escapeXPathLiteral(role)} and normalize-space()=${literal}]`;
    if (isUniqueMatch(withRole, element, rootDoc)) {
      return withRole;
    }
  }

  return null;
}

/**
 * Computes the 1-based positional index of `element` among siblings with the same tag/localName.
 */
function getSameTagSiblingPosition(element: Element): { index: number; total: number } {
  const parent = element.parentElement;
  if (!parent) {
    return { index: 1, total: 1 };
  }

  const targetTag = element.tagName.toLowerCase();
  let index = 0;
  let total = 0;
  for (let i = 0; i < parent.children.length; i += 1) {
    const child = parent.children.item(i);
    if (child && child.tagName.toLowerCase() === targetTag) {
      total += 1;
      if (child === element) {
        index = total;
      }
    }
  }

  return { index: index || 1, total: total || 1 };
}

/**
 * Builds a direct child-step relative path from `ancestor` (exclusive) down to `target` (inclusive).
 */
function buildRelativeStepPath(ancestor: Element, target: Element): string {
  const segments: string[] = [];
  let current: Element | null = target;

  while (current && current !== ancestor) {
    const tag = formatXPathTag(current);
    const { index, total } = getSameTagSiblingPosition(current);
    segments.unshift(total > 1 ? `${tag}[${index}]` : tag);
    current = current.parentElement;
  }

  return segments.join('/');
}

/**
 * Tier 3: Anchored relative path from nearest ancestor with a unique Tier 1 attribute.
 */
function tryTier3(element: Element, rootDoc: Document): string | null {
  const targetTag = formatXPathTag(element);
  let ancestor = element.parentElement;

  while (ancestor && ancestor.tagName.toLowerCase() !== 'html') {
    const isBody = ancestor.tagName.toLowerCase() === 'body';
    const anchorXPath = tryTier1(ancestor, rootDoc);

    if (anchorXPath) {
      // 3a. Anchor + target's non-unique Tier 1 attribute
      for (const attr of TIER1_ATTRIBUTES) {
        const val = getTier1AttributeValue(element, attr);
        if (!val) {
          continue;
        }
        const candidate = `${anchorXPath}//${targetTag}[@${attr}=${escapeXPathLiteral(val)}]`;
        if (isUniqueMatch(candidate, element, rootDoc)) {
          return candidate;
        }
      }

      // 3b. Anchor + target's interactive normalized text
      if (isInteractiveForText(element)) {
        const text = getConciseText(element);
        if (text) {
          const candidate = `${anchorXPath}//${targetTag}[normalize-space()=${escapeXPathLiteral(text)}]`;
          if (isUniqueMatch(candidate, element, rootDoc)) {
            return candidate;
          }
        }
      }

      // 3c. Anchor + descendant tag alone
      const simpleDescendant = `${anchorXPath}//${targetTag}`;
      if (isUniqueMatch(simpleDescendant, element, rootDoc)) {
        return simpleDescendant;
      }

      // 3d. Anchor + sibling-indexed descendant tag (e.g. //form[@id='checkout']//button[2])
      const { index } = getSameTagSiblingPosition(element);
      const indexedDescendant = `${anchorXPath}//${targetTag}[${index}]`;
      if (isUniqueMatch(indexedDescendant, element, rootDoc)) {
        return indexedDescendant;
      }

      // 3e. Anchor + explicit relative step chain
      const stepPath = buildRelativeStepPath(ancestor, element);
      if (stepPath.length > 0) {
        const fullRelative = `${anchorXPath}/${stepPath}`;
        if (isUniqueMatch(fullRelative, element, rootDoc)) {
          return fullRelative;
        }
      }
    }

    if (isBody) {
      break;
    }
    ancestor = ancestor.parentElement;
  }

  return null;
}

/**
 * Tier 4: Shortest indexed positional path from //body.
 */
function buildTier4(element: Element, rootDoc: Document): string {
  const tag = formatXPathTag(element);
  if (element === rootDoc.body) {
    return '//body';
  }
  if (element === rootDoc.documentElement) {
    return '/html';
  }

  if (rootDoc.body && rootDoc.body.contains(element)) {
    const relPath = buildRelativeStepPath(rootDoc.body, element);
    const bodyPath = `//body/${relPath}`;
    if (isUniqueMatch(bodyPath, element, rootDoc)) {
      return bodyPath;
    }
  }

  // Fallback with explicit document-order index over tag
  const candidates = rootDoc.evaluate(
    `//${tag}`,
    rootDoc,
    null,
    XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
    null
  );
  for (let i = 0; i < candidates.snapshotLength; i += 1) {
    if (candidates.snapshotItem(i) === element) {
      const indexed = `(//${tag})[${i + 1}]`;
      if (isUniqueMatch(indexed, element, rootDoc)) {
        return indexed;
      }
    }
  }

  return `//${tag}`;
}

/**
 * Generates a best-effort local XPath for an element located inside a ShadowRoot
 * (where document.evaluate on the outer Document cannot reach inside).
 */
function buildShadowLocalXPath(element: Element): string {
  const tag = formatXPathTag(element);
  for (const attr of TIER1_ATTRIBUTES) {
    const val = getTier1AttributeValue(element, attr);
    if (val) {
      return `//${tag}[@${attr}=${escapeXPathLiteral(val)}]`;
    }
  }
  if (isInteractiveForText(element)) {
    const text = getConciseText(element);
    if (text) {
      return `//${tag}[normalize-space()=${escapeXPathLiteral(text)}]`;
    }
  }
  const { index, total } = getSameTagSiblingPosition(element);
  return total > 1 ? `//${tag}[${index}]` : `//${tag}`;
}

/**
 * Generates a resilient, uniqueness-validated relative XPath for the given DOM element.
 * Enforces Tier 1 -> Tier 2 -> Tier 3 -> Tier 4 priority with mandatory snapshotLength === 1 validation.
 */
export function generateXPath(element: Element, doc?: Document): string {
  const rootNode = element.getRootNode();
  if (typeof ShadowRoot !== 'undefined' && rootNode instanceof ShadowRoot) {
    return buildShadowLocalXPath(element);
  }

  const rootDoc = doc ?? element.ownerDocument;

  const tier1 = tryTier1(element, rootDoc);
  if (tier1) {
    return tier1;
  }

  const tier2 = tryTier2(element, rootDoc);
  if (tier2) {
    return tier2;
  }

  const tier3 = tryTier3(element, rootDoc);
  if (tier3) {
    return tier3;
  }

  return buildTier4(element, rootDoc);
}
