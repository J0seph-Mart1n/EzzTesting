/**
 * Centralized escaping utilities for XPath, CSS, TypeScript, Python, Java, and Robot Framework.
 * Generators and locator builders must use these helpers instead of ad-hoc escaping.
 */

/**
 * Wraps a literal string safely for XPath expressions.
 * - Uses single quotes if the string contains no single quotes.
 * - Uses double quotes if it contains single quotes but no double quotes.
 * - Uses XPath concat() if it contains both single and double quotes.
 */
export function escapeXPathLiteral(value: string): string {
  if (!value.includes("'")) {
    return `'${value}'`;
  }
  if (!value.includes('"')) {
    return `"${value}"`;
  }

  const parts: string[] = [];
  const segments = value.split("'");
  segments.forEach((segment, index) => {
    if (segment.length > 0) {
      parts.push(`'${segment}'`);
    }
    if (index < segments.length - 1) {
      parts.push(`"'"`);
    }
  });

  return `concat(${parts.join(', ')})`;
}

/**
 * Returns a double-quoted TypeScript/JavaScript string literal.
 */
export function quoteTsString(value: string): string {
  return JSON.stringify(value)
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Returns a single-quoted TypeScript/JavaScript string literal.
 */
export function quoteTsSingleString(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return `'${escaped}'`;
}

/**
 * Returns a double-quoted Python string literal.
 */
export function quotePythonString(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}

/**
 * Returns a double-quoted Java string literal.
 */
export function quoteJavaString(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}

/**
 * Escapes an argument value for Robot Framework space-separated syntax.
 * Protects backslashes, variable syntax (${}, @{}, &{}, %{}), comments (#),
 * newlines/tabs, and multiple/leading/trailing spaces.
 */
export function escapeRobotArg(value: string): string {
  if (value.length === 0) {
    return '${EMPTY}';
  }

  let escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/([$@&%])\{/g, '\\$1{')
    .replace(/#/g, '\\#')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');

  // Preserve consecutive spaces (Robot splits on 2+ spaces)
  escaped = escaped.replace(/ {2,}/g, (match) => match.split('').join('\\'));

  // Preserve leading/trailing single spaces
  if (escaped.startsWith(' ')) {
    escaped = `\\${escaped}`;
  }
  if (escaped.endsWith(' ') && !escaped.endsWith('\\ ')) {
    escaped = `${escaped.slice(0, -1)}\\ `;
  }

  return escaped;
}

/**
 * Escapes a value for use inside a CSS attribute selector: [attr="..."].
 */
export function escapeCssAttrValue(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\a ');
}

/**
 * Escapes a CSS identifier (safe in both browser and jsdom environments).
 */
export function escapeCssIdent(value: string): string {
  if (typeof globalThis.CSS !== 'undefined' && typeof globalThis.CSS.escape === 'function') {
    return globalThis.CSS.escape(value);
  }
  return value.replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~\s])/g, '\\$1');
}

/**
 * Converts a user-supplied test name into a safe Python snake_case identifier.
 */
export function toPythonIdentifier(name: string, fallback = 'recorded_flow'): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) {
    return fallback;
  }
  return /^[0-9]/.test(cleaned) ? `test_${cleaned}` : cleaned;
}

/**
 * Converts a user-supplied test name into a safe Java PascalCase class/method suffix.
 */
export function toJavaPascalCase(name: string, fallback = 'RecordedFlow'): string {
  const parts = name
    .trim()
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);
  if (parts.length === 0) {
    return fallback;
  }
  const joined = parts
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  return /^[0-9]/.test(joined) ? `Test${joined}` : joined;
}

/**
 * Normalizes whitespace in visible DOM text matching XPath normalize-space().
 */
export function normalizeSpace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}
