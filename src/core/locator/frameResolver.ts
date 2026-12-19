import type { LocatorBundle } from '../types/ir';
import { generateCssAndAria } from './cssAriaFallback';
import { generateXPath } from './xpathGenerator';

/**
 * Resolves nested iframe chains from outermost to innermost document by walking
 * `window.frameElement` up to `window.top`.
 * Safely stops on cross-origin frame boundaries without throwing.
 */
export function resolveFrameXPaths(win: Window | null | undefined): string[] {
  const frameXPaths: string[] = [];
  let currentWindow: Window | null | undefined = win;

  const visited = new Set<Window>();
  while (currentWindow && !visited.has(currentWindow)) {
    visited.add(currentWindow);

    let frameEl: Element | null = null;
    let parentWindow: Window | null = null;
    try {
      frameEl = currentWindow.frameElement;
      parentWindow = currentWindow.parent;
    } catch {
      // Cross-origin frame boundary
      break;
    }

    if (!frameEl) {
      break;
    }

    try {
      const parentDoc = frameEl.ownerDocument;
      const frameXPath = generateXPath(frameEl, parentDoc);
      frameXPaths.unshift(frameXPath);
    } catch {
      break;
    }

    if (!parentWindow || parentWindow === currentWindow) {
      break;
    }
    currentWindow = parentWindow;
  }

  return frameXPaths;
}

/**
 * Builds the complete LocatorBundle (XPath, CSS fallback, ARIA, Shadow DOM info, and iframe chain)
 * for a DOM element.
 */
export function buildLocatorBundle(
  element: Element,
  composedPath?: readonly EventTarget[]
): LocatorBundle {
  const xpath = generateXPath(element);
  const cssAria = generateCssAndAria(element, composedPath);
  const frameXPaths = resolveFrameXPaths(element.ownerDocument.defaultView);

  return {
    xpath,
    css: cssAria.css,
    aria: cssAria.aria,
    inShadowDom: cssAria.inShadowDom,
    shadowWarning: cssAria.shadowWarning,
    frameXPaths,
  };
}
