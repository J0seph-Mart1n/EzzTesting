/**
 * Heuristic filters to reject volatile / auto-generated DOM IDs and CSS classes
 * (UUIDs, React :r0: / «r0», Emotion/MUI/Styled-Components hashes, long hex hashes, 4+ digits).
 */

const UUID_PATTERN =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const REACT_ID_PATTERN = /^(:r[0-9a-zA-Z]+:|«r[0-9a-zA-Z]+»|react-select-\d+.*)$/;

const CSS_IN_JS_PREFIX_PATTERN =
  /^(css|sc|jss|mui|chakra|ember|ng|svelte|astro|radix|headlessui|emotion)-[a-zA-Z0-9:_-]+$/;

const JSS_NUMERIC_PATTERN = /^(jss|mui|sc|css)\d+$/i;

const FOUR_CONSECUTIVE_DIGITS_PATTERN = /\d{4,}/;

const PURE_DIGITS_PATTERN = /^\d+$/;

const LONG_HEX_HASH_PATTERN = /(?:^|[-_])[0-9a-f]{8,}(?:$|[-_])/i;

const HASH_SUFFIX_PATTERN = /(?:__|[_-])[a-zA-Z0-9]{5,}$/;

const MIXED_HASH_TOKEN_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[a-zA-Z0-9]{6,}$/;

function hasAlphaAndDigit(token: string): boolean {
  return /[a-zA-Z]/.test(token) && /\d/.test(token);
}

/**
 * Returns true if the given attribute value looks dynamically generated and unstable.
 */
export function isDynamicValue(raw: string): boolean {
  const value = raw.trim();
  if (value.length === 0 || value.length > 64) {
    return true;
  }

  if (PURE_DIGITS_PATTERN.test(value)) {
    return true;
  }

  if (UUID_PATTERN.test(value)) {
    return true;
  }

  if (REACT_ID_PATTERN.test(value)) {
    return true;
  }

  if (CSS_IN_JS_PREFIX_PATTERN.test(value)) {
    return true;
  }

  if (JSS_NUMERIC_PATTERN.test(value)) {
    return true;
  }

  if (FOUR_CONSECUTIVE_DIGITS_PATTERN.test(value)) {
    return true;
  }

  const hexMatch = LONG_HEX_HASH_PATTERN.exec(value);
  if (hexMatch && hasAlphaAndDigit(hexMatch[0])) {
    return true;
  }

  if (MIXED_HASH_TOKEN_PATTERN.test(value)) {
    return true;
  }

  // Catch CSS-module / styled hash suffixes like Button__1a2B3c or card-a9f3e2
  const suffixMatch = HASH_SUFFIX_PATTERN.exec(value);
  if (suffixMatch) {
    const suffix = suffixMatch[0].replace(/^[_-]+/, '');
    if (hasAlphaAndDigit(suffix) && /[a-f0-9]{6,}/i.test(suffix)) {
      return true;
    }
    if (MIXED_HASH_TOKEN_PATTERN.test(suffix)) {
      return true;
    }
  }

  return false;
}

export function isDynamicId(id: string): boolean {
  return isDynamicValue(id);
}

export function isDynamicClass(className: string): boolean {
  return isDynamicValue(className);
}

export function isStableId(id: string | null | undefined): id is string {
  if (!id) {
    return false;
  }
  const trimmed = id.trim();
  return trimmed.length > 0 && !isDynamicId(trimmed);
}

export function isStableClass(className: string | null | undefined): className is string {
  if (!className) {
    return false;
  }
  const trimmed = className.trim();
  return trimmed.length > 0 && !isDynamicClass(trimmed);
}
