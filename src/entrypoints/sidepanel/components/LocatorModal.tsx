import React, { useEffect, useState } from 'react';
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

    const updated: RecordedStep = {
      ...step,
      ...(step.type === 'navigate' ? { url: url.trim() } : {}),
      ...(step.type === 'press' ? { key: key.trim() || 'Enter' } : {}),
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="locator-modal-title"
    >
      <div className="flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div>
            <h2 id="locator-modal-title" className="text-sm font-semibold text-slate-100">
              Inspect &amp; Edit Step
            </h2>
            <p className="font-mono text-[11px] uppercase tracking-wider text-indigo-400">
              {step.type}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="space-y-3 overflow-y-auto p-4 text-xs">
          {step.type === 'navigate' && (
            <div>
              <label
                htmlFor="step-url-input"
                className="mb-1 block font-medium text-slate-300"
              >
                Target URL
              </label>
              <input
                id="step-url-input"
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}

          {step.type === 'press' && (
            <div>
              <label
                htmlFor="step-key-input"
                className="mb-1 block font-medium text-slate-300"
              >
                Key Name
              </label>
              <input
                id="step-key-input"
                type="text"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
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
                className="mb-1 block font-medium text-slate-300"
              >
                Value
              </label>
              {step.isSensitive ? (
                <div className="flex items-center gap-2 rounded-md border border-rose-500/30 bg-rose-950/40 px-2.5 py-2 text-[11px] text-rose-200">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                  <span>
                    Sensitive password value is redacted and emitted as{' '}
                    <code className="font-mono font-semibold">TEST_PASSWORD</code>.
                  </span>
                </div>
              ) : (
                <input
                  id="step-value-input"
                  type="text"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
              )}
            </div>
          )}

          {step.locators && (
            <>
              {step.locators.inShadowDom && (
                <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-950/40 px-2.5 py-2 text-[11px] text-amber-200">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                  <span>
                    {step.locators.shadowWarning ??
                      'Element resides in a Shadow DOM. CSS selector fallback is used automatically.'}
                  </span>
                </div>
              )}

              <div>
                <span className="mb-1.5 block font-medium text-slate-300">
                  Preferred Locator Strategy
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
                        className={`rounded-md border px-2 py-1.5 font-mono text-[11px] font-semibold uppercase transition ${
                          isActive
                            ? 'border-indigo-500 bg-indigo-600/25 text-indigo-200'
                            : isAriaDisabled
                              ? 'border-slate-800 bg-slate-950/50 text-slate-600 cursor-not-allowed'
                              : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200 cursor-pointer'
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
                  className="mb-1 block font-medium text-slate-300"
                >
                  XPath Locator
                </label>
                <textarea
                  id="step-xpath-input"
                  rows={2}
                  value={xpath}
                  onChange={(e) => setXpath(e.target.value)}
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="step-css-input"
                  className="mb-1 block font-medium text-slate-300"
                >
                  CSS Selector Fallback
                </label>
                <textarea
                  id="step-css-input"
                  rows={2}
                  value={css}
                  onChange={(e) => setCss(e.target.value)}
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="step-aria-input"
                  className="mb-1 block font-medium text-slate-300"
                >
                  ARIA Role Locator (optional)
                </label>
                <input
                  id="step-aria-input"
                  type="text"
                  value={aria}
                  onChange={(e) => setAria(e.target.value)}
                  placeholder='role=button[name="Sign In"]'
                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              {step.locators.frameXPaths.length > 0 && (
                <div className="rounded-md border border-purple-500/30 bg-purple-950/30 p-2.5">
                  <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-purple-300">
                    <Layers className="h-3.5 w-3.5" />
                    <span>Iframe Chain (Outer → Inner)</span>
                  </div>
                  <ol className="space-y-1 font-mono text-[11px] text-purple-200/90">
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

          <div className="flex items-center justify-end gap-2 border-t border-slate-800 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
