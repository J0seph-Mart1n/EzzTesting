import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Layers,
  Lock,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { ActionType, RecordedStep } from '../../../core/types/ir';

export interface StepListProps {
  steps: readonly RecordedStep[];
  onStartRecording: () => void;
  onEditStep: (step: RecordedStep) => void;
  onDeleteStep: (stepId: string) => void;
  onReorderStep: (fromIndex: number, toIndex: number) => void;
}

type ActionCategory = 'navigation' | 'interaction' | 'assertion';

const ACTION_META: Record<ActionType, { label: string; category: ActionCategory }> = {
  navigate: { label: 'GOTO', category: 'navigation' },
  goBack: { label: 'BACK', category: 'navigation' },
  goForward: { label: 'FORWARD', category: 'navigation' },
  reload: { label: 'REFRESH', category: 'navigation' },
  click: { label: 'CLICK', category: 'interaction' },
  dblclick: { label: 'DBLCLICK', category: 'interaction' },
  fill: { label: 'FILL', category: 'interaction' },
  select: { label: 'SELECT', category: 'interaction' },
  check: { label: 'CHECK', category: 'interaction' },
  uncheck: { label: 'UNCHECK', category: 'interaction' },
  press: { label: 'PRESS', category: 'interaction' },
  scroll: { label: 'SCROLL', category: 'interaction' },
  screenshot: { label: 'SCREENSHOT', category: 'assertion' },
  openNewTab: { label: 'NEW TAB', category: 'navigation' },
  switchWindow: { label: 'SWITCH TAB', category: 'navigation' },
  closeWindow: { label: 'CLOSE TAB', category: 'navigation' },
  assertVisible: { label: 'ASSERT VIS', category: 'assertion' },
  assertText: { label: 'ASSERT TXT', category: 'assertion' },
  assertValue: { label: 'ASSERT VAL', category: 'assertion' },
};

const CATEGORY_TAG_CLASS: Record<ActionCategory, string> = {
  navigation: 'border-line-strong bg-tray text-ink-secondary',
  interaction: 'border-line-strong bg-canvas text-ink',
  assertion: 'border-assert-border bg-assert-soft text-assert-text',
};

const CATEGORY_STRIPE_CLASS: Record<ActionCategory, string> = {
  navigation: 'border-l-2 border-l-line-strong',
  interaction: 'border-l-2 border-l-transparent',
  assertion: 'border-l-2 border-l-assert-text',
};

function getPrimaryTargetText(step: RecordedStep): string {
  if (step.type === 'navigate') {
    return step.url ?? 'about:blank';
  }
  if (step.type === 'goBack') {
    return step.url ? `Back → ${step.url}` : 'Browser Back';
  }
  if (step.type === 'goForward') {
    return step.url ? `Forward → ${step.url}` : 'Browser Forward';
  }
  if (step.type === 'reload') {
    return step.url ? `Reload ${step.url}` : 'Reload Current Page';
  }
  if (step.type === 'scroll') {
    return `window.scrollTo(${Math.round(step.scrollX ?? 0)}, ${Math.round(step.scrollY ?? 0)})`;
  }
  if (step.type === 'screenshot') {
    return `screenshots/${step.value?.trim() || 'screenshot.png'}`;
  }
  if (step.type === 'openNewTab') {
    return step.url ?? 'about:blank';
  }
  if (step.type === 'switchWindow') {
    const label = `Window #${(step.windowIndex ?? 0) + 1}`;
    return step.url ? `${label} — ${step.url}` : label;
  }
  if (step.type === 'closeWindow') {
    return `Close Window #${(step.windowIndex ?? 0) + 1}`;
  }
  const loc = step.locators;
  if (!loc) {
    return step.key ? `Keyboard: ${step.key}` : '(document)';
  }
  if (loc.inShadowDom) {
    return loc.css;
  }
  if (step.preferredStrategy === 'css') {
    return loc.css;
  }
  if (step.preferredStrategy === 'aria' && loc.aria) {
    return loc.aria;
  }
  return loc.xpath;
}

function getActiveStrategyLabel(step: RecordedStep): string | null {
  if (!step.locators) {
    return null;
  }
  if (step.locators.inShadowDom) {
    return 'CSS';
  }
  if (step.preferredStrategy === 'css') {
    return 'CSS';
  }
  if (step.preferredStrategy === 'aria' && step.locators.aria) {
    return 'ARIA';
  }
  return 'XPATH';
}

export function StepList({
  steps,
  onStartRecording,
  onEditStep,
  onDeleteStep,
  onReorderStep,
}: StepListProps) {
  if (steps.length === 0) {
    return (
      <div className="p-4">
        <div
          role="status"
          className="rounded-[3px] border border-line bg-paper p-4"
        >
          <p className="font-mono text-[10px] font-semibold uppercase tracking-widest text-ink-muted">
            Standby // 0 Steps Captured
          </p>
          <h2 className="mt-1.5 text-sm font-semibold text-ink">
            Ready to record a browser flow
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
            Interactions normalize into framework-agnostic IR with validated XPaths, then export
            as a 3-layer Gherkin project or single script.
          </p>

          <ol className="mt-3 space-y-1.5 border-t border-line pt-3 text-xs text-ink-secondary">
            <li className="flex items-baseline gap-2">
              <span className="font-mono text-[10px] font-semibold text-ink-muted">01</span>
              <span>Enter a URL above and click <strong className="font-semibold text-ink">Launch</strong>, or record the active tab.</span>
            </li>
            <li className="flex items-baseline gap-2">
              <span className="font-mono text-[10px] font-semibold text-ink-muted">02</span>
              <span>Click, fill inputs, or toggle <strong className="font-semibold text-ink">Assert</strong> to verify page text.</span>
            </li>
            <li className="flex items-baseline gap-2">
              <span className="font-mono text-[10px] font-semibold text-ink-muted">03</span>
              <span>Switch to <strong className="font-semibold text-ink">Code</strong> to preview and download a 3-layer <code className="font-mono text-[11px] text-ink">.zip</code>.</span>
            </li>
          </ol>

          <button
            type="button"
            onClick={onStartRecording}
            className="mt-4 inline-flex items-center gap-1.5 rounded-[3px] border border-rec bg-rec px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rec-hover active:translate-y-px cursor-pointer"
          >
            <span className="h-2 w-2 rounded-full bg-white" />
            <span>Start Recording Active Tab</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <ol className="divide-y divide-line bg-paper">
      {steps.map((step, index) => {
        const meta = ACTION_META[step.type];
        const primaryTarget = getPrimaryTargetText(step);
        const strategyLabel = getActiveStrategyLabel(step);
        const frameCount = step.locators?.frameXPaths.length ?? 0;

        return (
          <li
            key={step.id}
            className={`group flex items-start gap-2 px-3 py-2 transition-colors hover:bg-canvas/70 ${CATEGORY_STRIPE_CLASS[meta.category]}`}
          >
            <span className="mt-0.5 w-5 shrink-0 font-mono text-[10px] font-medium tabular-nums text-ink-muted">
              {String(index + 1).padStart(2, '0')}
            </span>

            <button
              type="button"
              onClick={() => onEditStep(step)}
              className="min-w-0 flex-1 text-left cursor-pointer"
              title="Inspect or override locator and value"
            >
              <div className="flex flex-wrap items-center gap-1">
                <span
                  className={`inline-flex items-center rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-tight ${CATEGORY_TAG_CLASS[meta.category]}`}
                >
                  {meta.label}
                </span>

                {strategyLabel && (
                  <span className="font-mono text-[9px] font-medium uppercase tracking-wider text-ink-muted">
                    {strategyLabel}
                  </span>
                )}

                {step.locators?.inShadowDom && (
                  <span
                    className="inline-flex items-center gap-0.5 rounded-[2px] border border-warn-border bg-warn-soft px-1 py-0.5 font-mono text-[9px] font-semibold text-warn"
                    title={step.locators.shadowWarning}
                  >
                    <AlertTriangle className="h-2.5 w-2.5" />
                    SHADOW
                  </span>
                )}

                {frameCount > 0 && (
                  <span
                    className="inline-flex items-center gap-0.5 rounded-[2px] border border-line-strong bg-tray px-1 py-0.5 font-mono text-[9px] font-semibold text-ink-secondary"
                    title={`Inside ${frameCount} nested iframe(s)`}
                  >
                    <Layers className="h-2.5 w-2.5" />
                    FRAME{frameCount > 1 ? ` ×${frameCount}` : ''}
                  </span>
                )}

                {step.isSensitive && (
                  <span
                    className="inline-flex items-center gap-0.5 rounded-[2px] border border-secret-border bg-secret-soft px-1 py-0.5 font-mono text-[9px] font-semibold text-secret"
                    title="Password redacted as TEST_PASSWORD environment variable"
                  >
                    <Lock className="h-2.5 w-2.5" />
                    SECRET
                  </span>
                )}
              </div>

              <div className="mt-1 truncate font-mono text-[11px] text-ink">
                {primaryTarget}
              </div>

              {(step.value !== undefined || step.key !== undefined) &&
                step.type !== 'navigate' &&
                step.type !== 'screenshot' && (
                <div className="mt-0.5 truncate text-[11px] text-ink-secondary">
                  {step.isSensitive ? (
                    <span className="font-mono text-secret">TEST_PASSWORD (redacted)</span>
                  ) : step.key ? (
                    <span>
                      Key{' '}
                      <code className="rounded-[2px] border border-line bg-canvas px-1 font-mono text-[10px] text-ink">
                        {step.key}
                      </code>
                    </span>
                  ) : (
                    <span>
                      Value{' '}
                      <code className="rounded-[2px] border border-line bg-canvas px-1 font-mono text-[10px] text-ink">
                        {step.value}
                      </code>
                    </span>
                  )}
                </div>
              )}
            </button>

            {/* Row Controls */}
            <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
              <button
                type="button"
                onClick={() => onReorderStep(index, index - 1)}
                disabled={index === 0}
                aria-label={`Move step ${index + 1} up`}
                className="rounded-[2px] p-1 text-ink-muted hover:bg-tray hover:text-ink disabled:opacity-25 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onReorderStep(index, index + 1)}
                disabled={index === steps.length - 1}
                aria-label={`Move step ${index + 1} down`}
                className="rounded-[2px] p-1 text-ink-muted hover:bg-tray hover:text-ink disabled:opacity-25 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onEditStep(step)}
                aria-label={`Edit step ${index + 1} locator`}
                className="rounded-[2px] p-1 text-ink-muted hover:bg-tray hover:text-ink cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteStep(step.id)}
                aria-label={`Delete step ${index + 1}`}
                className="rounded-[2px] p-1 text-ink-muted hover:bg-rec-soft hover:text-rec-text cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
