import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Edit3,
  Layers,
  Lock,
  MousePointerClick,
  Trash2,
} from 'lucide-react';
import type { ActionType, RecordedStep } from '../../../core/types/ir';

export interface StepListProps {
  steps: readonly RecordedStep[];
  onEditStep: (step: RecordedStep) => void;
  onDeleteStep: (stepId: string) => void;
  onReorderStep: (fromIndex: number, toIndex: number) => void;
}

const ACTION_BADGE_STYLES: Record<ActionType, { label: string; className: string }> = {
  navigate: {
    label: 'NAVIGATE',
    className: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
  },
  click: {
    label: 'CLICK',
    className: 'bg-indigo-500/15 text-indigo-300 ring-indigo-500/30',
  },
  dblclick: {
    label: 'DBLCLICK',
    className: 'bg-violet-500/15 text-violet-300 ring-violet-500/30',
  },
  fill: {
    label: 'FILL',
    className: 'bg-amber-500/15 text-amber-300 ring-amber-500/30',
  },
  select: {
    label: 'SELECT',
    className: 'bg-cyan-500/15 text-cyan-300 ring-cyan-500/30',
  },
  check: {
    label: 'CHECK',
    className: 'bg-teal-500/15 text-teal-300 ring-teal-500/30',
  },
  uncheck: {
    label: 'UNCHECK',
    className: 'bg-slate-500/20 text-slate-300 ring-slate-500/30',
  },
  press: {
    label: 'PRESS',
    className: 'bg-fuchsia-500/15 text-fuchsia-300 ring-fuchsia-500/30',
  },
  assertVisible: {
    label: 'ASSERT VIS',
    className: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
  },
  assertText: {
    label: 'ASSERT TEXT',
    className: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
  },
  assertValue: {
    label: 'ASSERT VAL',
    className: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
  },
};

function getPrimaryTargetText(step: RecordedStep): string {
  if (step.type === 'navigate') {
    return step.url ?? 'about:blank';
  }
  const loc = step.locators;
  if (!loc) {
    return step.key ? `Key: ${step.key}` : '(page)';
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

function getActiveStrategyBadge(step: RecordedStep): string | null {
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
  onEditStep,
  onDeleteStep,
  onReorderStep,
}: StepListProps) {
  if (steps.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 py-10 text-center">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 ring-1 ring-slate-800">
          <MousePointerClick className="h-5 w-5 text-indigo-400" />
        </div>
        <h2 className="text-sm font-medium text-slate-200">No steps recorded yet</h2>
        <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-slate-400">
          Enter a target URL above and click <strong className="text-slate-200">Open &amp; Record</strong>, or click{' '}
          <strong className="text-slate-200">Record Tab</strong> to capture clicks, inputs, and assertions on the active page.
        </p>
      </div>
    );
  }

  return (
    <ol className="divide-y divide-slate-800/80">
      {steps.map((step, index) => {
        const badge = ACTION_BADGE_STYLES[step.type];
        const primaryTarget = getPrimaryTargetText(step);
        const strategyLabel = getActiveStrategyBadge(step);
        const frameCount = step.locators?.frameXPaths.length ?? 0;

        return (
          <li
            key={step.id}
            className="group flex items-start gap-2 px-3 py-2.5 transition hover:bg-slate-900/70"
          >
            <span className="mt-0.5 w-5 shrink-0 font-mono text-[10px] font-medium text-slate-500">
              {String(index + 1).padStart(2, '0')}
            </span>

            <button
              type="button"
              onClick={() => onEditStep(step)}
              className="min-w-0 flex-1 text-left focus:outline-none cursor-pointer"
              title="Click to inspect or override locators and step details"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ring-1 ${badge.className}`}
                >
                  {badge.label}
                </span>

                {strategyLabel && (
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9px] font-medium text-slate-400">
                    {strategyLabel}
                  </span>
                )}

                {step.locators?.inShadowDom && (
                  <span
                    className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-amber-300 ring-1 ring-amber-500/30"
                    title={step.locators.shadowWarning}
                  >
                    <AlertTriangle className="h-2.5 w-2.5" />
                    SHADOW
                  </span>
                )}

                {frameCount > 0 && (
                  <span
                    className="inline-flex items-center gap-0.5 rounded bg-purple-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-purple-300 ring-1 ring-purple-500/30"
                    title={`Inside ${frameCount} nested iframe(s)`}
                  >
                    <Layers className="h-2.5 w-2.5" />
                    IFRAME{frameCount > 1 ? ` ×${frameCount}` : ''}
                  </span>
                )}

                {step.isSensitive && (
                  <span
                    className="inline-flex items-center gap-0.5 rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-rose-300 ring-1 ring-rose-500/30"
                    title="Password masked as TEST_PASSWORD environment variable"
                  >
                    <Lock className="h-2.5 w-2.5" />
                    ENV SECRET
                  </span>
                )}
              </div>

              <div className="mt-1 truncate font-mono text-[11px] text-slate-200">
                {primaryTarget}
              </div>

              {(step.value !== undefined || step.key !== undefined) && step.type !== 'navigate' && (
                <div className="mt-0.5 truncate text-[11px] text-slate-400">
                  {step.isSensitive ? (
                    <span className="font-mono text-rose-300/90">TEST_PASSWORD (redacted)</span>
                  ) : step.key ? (
                    <span>
                      Key: <code className="rounded bg-slate-800 px-1 text-slate-200">{step.key}</code>
                    </span>
                  ) : (
                    <span>
                      Value: <code className="rounded bg-slate-800 px-1 text-slate-200">{step.value}</code>
                    </span>
                  )}
                </div>
              )}
            </button>

            {/* Row Actions */}
            <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition group-hover:opacity-100">
              <button
                type="button"
                onClick={() => onReorderStep(index, index - 1)}
                disabled={index === 0}
                aria-label={`Move step ${index + 1} up`}
                className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onReorderStep(index, index + 1)}
                disabled={index === steps.length - 1}
                aria-label={`Move step ${index + 1} down`}
                className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-slate-200 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onEditStep(step)}
                aria-label={`Edit step ${index + 1} locator`}
                className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-indigo-300 cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteStep(step.id)}
                aria-label={`Delete step ${index + 1}`}
                className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400 cursor-pointer"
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
