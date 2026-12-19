/**
 * Hover bounding-box & floating locator tooltip injected onto the target page during recording.
 * Every injected DOM node carries `data-recorder-ui="true"` so capture listeners ignore them.
 */

const OVERLAY_ATTR = 'data-recorder-ui';
const MAX_TOOLTIP_LEN = 72;

export function isRecorderUiTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  return Boolean(target.closest(`[${OVERLAY_ATTR}="true"]`));
}

export class HighlightOverlay {
  private container: HTMLDivElement | null = null;
  private box: HTMLDivElement | null = null;
  private tooltip: HTMLDivElement | null = null;

  public mount(): void {
    if (this.container && document.documentElement.contains(this.container)) {
      return;
    }

    const container = document.createElement('div');
    container.setAttribute(OVERLAY_ATTR, 'true');
    container.setAttribute('data-ezztesting-overlay', 'container');
    Object.assign(container.style, {
      position: 'fixed',
      inset: '0',
      pointerEvents: 'none',
      zIndex: '2147483647',
      display: 'none',
    } satisfies Partial<CSSStyleDeclaration>);

    const box = document.createElement('div');
    box.setAttribute(OVERLAY_ATTR, 'true');
    Object.assign(box.style, {
      position: 'fixed',
      boxSizing: 'border-box',
      borderRadius: '4px',
      transition: 'all 45ms ease-out',
      pointerEvents: 'none',
    } satisfies Partial<CSSStyleDeclaration>);

    const tooltip = document.createElement('div');
    tooltip.setAttribute(OVERLAY_ATTR, 'true');
    Object.assign(tooltip.style, {
      position: 'fixed',
      maxWidth: '420px',
      padding: '3px 8px',
      borderRadius: '4px',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
      fontSize: '11px',
      lineHeight: '1.35',
      fontWeight: '600',
      color: '#f8fafc',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.35)',
      pointerEvents: 'none',
    } satisfies Partial<CSSStyleDeclaration>);

    container.appendChild(box);
    container.appendChild(tooltip);
    (document.body ?? document.documentElement).appendChild(container);

    this.container = container;
    this.box = box;
    this.tooltip = tooltip;
  }

  public update(element: Element, locatorText: string, assertMode: boolean): void {
    if (!this.container || !this.box || !this.tooltip) {
      this.mount();
    }
    if (!this.container || !this.box || !this.tooltip) {
      return;
    }

    const rect = element.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      this.hide();
      return;
    }

    const borderColor = assertMode ? '#10b981' : '#f43f5e';
    const fillColor = assertMode ? 'rgba(16, 185, 129, 0.14)' : 'rgba(244, 63, 94, 0.12)';
    const badgeBg = assertMode ? '#059669' : '#e11d48';

    this.container.style.display = 'block';

    Object.assign(this.box.style, {
      top: `${rect.top}px`,
      left: `${rect.left}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      border: `2px solid ${borderColor}`,
      backgroundColor: fillColor,
    } satisfies Partial<CSSStyleDeclaration>);

    const truncated =
      locatorText.length > MAX_TOOLTIP_LEN
        ? `${locatorText.slice(0, MAX_TOOLTIP_LEN - 1)}…`
        : locatorText;

    const prefix = assertMode ? 'ASSERT  ' : '';
    this.tooltip.textContent = `${prefix}${truncated}`;
    this.tooltip.style.backgroundColor = badgeBg;

    const tooltipHeight = 24;
    const placeAbove = rect.top > tooltipHeight + 8;
    const topPos = placeAbove
      ? Math.max(4, rect.top - tooltipHeight - 4)
      : Math.min(window.innerHeight - tooltipHeight - 4, rect.bottom + 4);
    const leftPos = Math.max(4, Math.min(rect.left, window.innerWidth - 260));

    this.tooltip.style.top = `${topPos}px`;
    this.tooltip.style.left = `${leftPos}px`;
  }

  public hide(): void {
    if (this.container) {
      this.container.style.display = 'none';
    }
  }

  public unmount(): void {
    if (this.container) {
      this.container.remove();
    }
    this.container = null;
    this.box = null;
    this.tooltip = null;
  }
}
