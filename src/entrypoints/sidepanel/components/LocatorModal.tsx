import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Layers, Lock, X } from 'lucide-react';
import type { LocatorStrategy, RecordedStep } from '../../../core/types/ir';

export interface LocatorModalProps {
  step: RecordedStep | null;
  onClose: () => void;
  onSave: (updatedStep: RecordedStep) => void;
}

export function LocatorModal({ step, onClose, onSave }: LocatorModalProps) {
  const [xpath, setXpath] = useState('');
  const [css, setCss] = useState('');
  const [aria, setAria] = useState('');
  const [preferredStrategy, setPreferredStrategy] = useState<LocatorStrategy>('xpath');
  const [value, setValue] = useState('');
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [scrollX, setScrollX] = useState('0');
  const [scrollY, setScrollY] = useState('0');
  const [windowIndex, setWindowIndex] = useState('0');

  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!step) {
      return;
    }
    setXpath(step.locators?.xpath ?? '');
    setCss(step.locators?.css ?? '');
    setAria(step.locators?.aria ?? '');
    setPreferredStrategy(
      step.preferredStrategy ?? (step.locators?.inShadowDom ? 'css' : 'xpath')
    );
    setValue(step.value ?? '');
    setUrl(step.url ?? '');
    setKey(step.key ?? '');
    setScrollX(String(Math.round(step.scrollX ?? 0)));
    setScrollY(String(Math.round(step.scrollY ?? 0)));
    setWindowIndex(String(Math.max(0, Math.round(step.windowIndex ?? 0))));

    closeButtonRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (!step) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [step, onClose]);

  if (!step) {
    return null;
  }

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const parsedScrollX = Number.parseInt(scrollX, 10);
    const parsedScrollY = Number.parseInt(scrollY, 10);
    const parsedWindowIndex = Number.parseInt(windowIndex, 10);

    const updated: RecordedStep = {
      ...step,
      ...(step.type === 'navigate' || step.type === 'openNewTab' ? { url: url.trim() } : {}),
      ...(step.type === 'press' ? { key: key.trim() || 'Enter' } : {}),
      ...(step.type === 'scroll'
        ? {
            scrollX: Number.isNaN(parsedScrollX) ? 0 : parsedScrollX,
            scrollY: Number.isNaN(parsedScrollY) ? 0 : parsedScrollY,
          }
        : {}),
      ...(step.type === 'screenshot'
        ? {
            value: value.trim() || 'screenshot.png',
          }
        : {}),
      ...(step.type === 'switchWindow' || step.type === 'closeWindow'
        ? {
            windowIndex: Number.isNaN(parsedWindowIndex) ? 0 : Math.max(0, parsedWindowIndex),
          }
        : {}),
      ...(!step.isSensitive &&
      (step.type === 'fill' ||
        step.type === 'select' ||
        step.type === 'assertText' ||
        step.type === 'assertValue')
        ? { value }
        : {}),
      ...(step.locators
        ? {
            preferredStrategy,
            locators: {
              ...step.locators,
              xpath: xpath.trim(),
              css: css.trim(),
              aria: aria.trim() || undefined,
            },
          }
        : {}),
    };

    onSave(updated);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="locator-modal-title"
    >
      <div className="flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-[4px] border border-line-strong bg-paper shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-line bg-canvas px-4 py-2.5">
          <div>
            <h2 id="locator-modal-title" className="text-xs font-bold uppercase tracking-wider text-ink">
              Step Inspector
            </h2>
            <p className="font-mono text-[10px] uppercase tracking-widest text-ink-muted">
              Action // {step.type}
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close step inspector"
            className="rounded-[2px] p-1 text-ink-secondary hover:bg-tray hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="space-y-3 overflow-y-auto p-4 text-xs">
          {(step.type === 'navigate' || step.type === 'openNewTab') && (
            <div>
              <label
                htmlFor="step-url-input"
                className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted"
              >
                Target URL
              </label>
              <input
                id="step-url-input"
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full rounded-[3px] border border-line-strong bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink focus:border-ink"
              />
            </div>
          )}

          {step.type === 'press' && (
            <div>
              <label
                htmlFor="step-key-input"
                className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted"
              >
                Key Name
              </label>
              <input
                id="step-key-input"
                type="text"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                className="w-full rounded-[3px] border border-line-strong bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink focus:border-ink"
              />
            </div>
          )}

          {step.type === 'screenshot' && (
            <div>
              <label
                htmlFor="step-screenshot-input"
                className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted"
              >
                Screenshot Filename
              </label>
              <input
                id="step-screenshot-input"
                type="text"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="checkout_step.png"
                className="w-full rounded-[3px] border border-line-strong bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink focus:border-ink"
              />
            </div>
          )}

          {step.type === 'scroll' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="step-scroll-x"
                  className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted"
                >
                  Scroll X (px)
                </label>
                <input
                  id="step-scroll-x"
                  type="number"
                  value={scrollX}
                  onChange={(e) => setScrollX(e.target.value)}
                  className="w-full rounded-[3px] border border-line-strong bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink focus:border-ink"
                />
              </div>
              <div>
                <label
                  htmlFor="step-scroll-y"
                  className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted"
                >
                  Scroll Y (px)
                </label>
                <input
                  id="step-scroll-y"
                  type="number"
                  value={scrollY}
                  onChange={(e) => setScrollY(e.target.value)}
                  className="w-full rounded-[3px] border border-line-strong bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink focus:border-ink"
                />
              </div>
            </div>
          )}

          {(step.type === 'switchWindow' || step.type === 'closeWindow') && (
            <div>
              <label
                htmlFor="step-window-index"
                className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted"
              >
                Window Handle Index (0 = Main Window)
              </label>
              <input
                id="step-window-index"
                type="number"
                min={0}
                value={windowIndex}
                onChange={(e) => setWindowIndex(e.target.value)}
                className="w-full rounded-[3px] border border-line-strong bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink focus:border-ink"
              />
            </div>
          )}

          {(step.type === 'fill' ||
            step.type === 'select' ||
            step.type === 'assertText' ||
            step.type === 'assertValue') && (
            <div>
              <label
                htmlFor="step-value-input"
                className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted"
              >
                Value
              </label>
              {step.isSensitive ? (
                <div className="flex items-center gap-2 rounded-[3px] border border-secret-border bg-secret-soft px-2.5 py-2 text-[11px] text-secret">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Redacted password field. Emitted as{' '}
                    <code className="font-mono font-semibold">TEST_PASSWORD</code>.
                  </span>
                </div>
              ) : (
                <input
                  id="step-value-input"
                  type="text"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  className="w-full rounded-[3px] border border-line-strong bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink focus:border-ink"
                />
              )}
            </div>
          )}

          {step.locators && (
            <>
              {step.locators.inShadowDom && (
                <div className="flex items-start gap-2 rounded-[3px] border border-warn-border bg-warn-soft px-2.5 py-2 text-[11px] text-warn">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    {step.locators.shadowWarning ??
                      'Element is inside Shadow DOM. CSS selector fallback is used automatically.'}
                  </span>
                </div>
              )}

              <div>
                <span className="mb-1.5 block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                  Preferred Strategy
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['xpath', 'css', 'aria'] as const).map((strategy) => {
                    const isAriaDisabled = strategy === 'aria' && !aria.trim();
                    const isActive = preferredStrategy === strategy;
                    return (
                      <button
                        key={strategy}
                        type="button"
                        disabled={isAriaDisabled}
                        onClick={() => setPreferredStrategy(strategy)}
                        className={`rounded-[3px] border px-2 py-1.5 font-mono text-[11px] font-semibold uppercase transition-colors ${
                          isActive
                            ? 'border-ink bg-ink text-canvas'
                            : isAriaDisabled
                              ? 'border-line bg-canvas text-ink-muted opacity-45 cursor-not-allowed'
                              : 'border-line-strong bg-paper text-ink-secondary hover:bg-tray-hover hover:text-ink cursor-pointer'
                        }`}
                      >
                        {strategy}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="step-xpath-input"
                  className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted"
                >
                  XPath Locator
                </label>
                <textarea
                  id="step-xpath-input"
                  rows={2}
                  value={xpath}
                  onChange={(e) => setXpath(e.target.value)}
                  className="w-full rounded-[3px] border border-line-strong bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink focus:border-ink"
                />
              </div>

              <div>
                <label
                  htmlFor="step-css-input"
                  className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted"
                >
                  CSS Selector Fallback
                </label>
                <textarea
                  id="step-css-input"
                  rows={2}
                  value={css}
                  onChange={(e) => setCss(e.target.value)}
                  className="w-full rounded-[3px] border border-line-strong bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink focus:border-ink"
                />
              </div>

              <div>
                <label
                  htmlFor="step-aria-input"
                  className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted"
                >
                  ARIA Role Locator
                </label>
                <input
                  id="step-aria-input"
                  type="text"
                  value={aria}
                  onChange={(e) => setAria(e.target.value)}
                  placeholder='role=button[name="Sign In"]'
                  className="w-full rounded-[3px] border border-line-strong bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-ink"
                />
              </div>

              {step.locators.frameXPaths.length > 0 && (
                <div className="rounded-[3px] border border-line-strong bg-tray p-2.5">
                  <div className="mb-1 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-secondary">
                    <Layers className="h-3.5 w-3.5" />
                    <span>Iframe Chain (Outer → Inner)</span>
                  </div>
                  <ol className="space-y-1 font-mono text-[11px] text-ink">
                    {step.locators.frameXPaths.map((frameXp, idx) => (
                      <li key={`${frameXp}-${idx}`} className="truncate">
                        {idx + 1}. {frameXp}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-[3px] border border-line-strong bg-paper px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-tray hover:text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-[3px] border border-ink bg-ink px-3 py-1.5 text-xs font-semibold text-canvas hover:bg-ink-soft active:translate-y-px cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
