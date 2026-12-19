import React from 'react';
import {
  ArrowUpRight,
  Camera,
  Crosshair,
  Pause,
  Play,
  Square,
  Trash2,
} from 'lucide-react';
import type { RecordingStatus } from '../../../core/types/ir';

export interface ControlBarProps {
  status: RecordingStatus;
  assertMode: boolean;
  targetUrl: string;
  stepCount: number;
  errorMessage: string | null;
  onTargetUrlChange: (url: string) => void;
  onOpenAndRecord: () => void;
  onStartRecording: () => void;
  onPauseRecording: () => void;
  onResumeRecording: () => void;
  onStopRecording: () => void;
  onToggleAssertMode: () => void;
  onAddScreenshot: () => void;
  onClearSteps: () => void;
}

function BrandMark({ isRecording, isAssert }: { isRecording: boolean; isAssert: boolean }) {
  const dotColor = isRecording ? (isAssert ? '#4ec788' : '#ff5638') : '#f2f0ea';
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M2 6V2.75C2 2.336 2.336 2 2.75 2H6M12 2H15.25C15.664 2 16 2.336 16 2.75V6M16 12V15.25C16 15.664 15.664 16 15.25 16H12M6 16H2.75C2.336 16 2 15.664 2 15.25V12"
        stroke="#f2f0ea"
        strokeWidth="1.5"
        strokeLinecap="square"
      />
      <rect x="6.5" y="6.5" width="5" height="5" fill={dotColor} />
    </svg>
  );
}

export function ControlBar({
  status,
  assertMode,
  targetUrl,
  stepCount,
  errorMessage,
  onTargetUrlChange,
  onOpenAndRecord,
  onStartRecording,
  onPauseRecording,
  onResumeRecording,
  onStopRecording,
  onToggleAssertMode,
  onAddScreenshot,
  onClearSteps,
}: ControlBarProps) {
  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onOpenAndRecord();
  };

  const isRecording = status === 'recording';

  return (
    <header className="shrink-0 border-b border-line bg-canvas px-3 py-2.5">
      {/* Top Instrument Strip */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <BrandMark isRecording={isRecording} isAssert={assertMode} />
          <div className="flex min-w-0 items-baseline gap-1.5">
            <h1 className="truncate text-[13px] font-bold tracking-tight text-ink">
              EzzTesting
            </h1>
            <span className="font-mono text-[10px] font-medium uppercase tracking-widest text-ink-muted">
              REC
            </span>
          </div>
        </div>

        {/* Mechanical Status Readout */}
        <div role="status" className="shrink-0">
          {status === 'recording' && !assertMode && (
            <span className="inline-flex items-center gap-1.5 rounded-[3px] border border-rec-border bg-rec-soft px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-rec-text">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rec-text" />
              Recording
            </span>
          )}
          {status === 'recording' && assertMode && (
            <span className="inline-flex items-center gap-1.5 rounded-[3px] border border-assert-border bg-assert-soft px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-assert-text">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-assert-text" />
              Assert
            </span>
          )}
          {status === 'paused' && (
            <span className="inline-flex items-center gap-1.5 rounded-[3px] border border-warn-border bg-warn-soft px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-warn">
              <span className="h-1.5 w-1.5 bg-warn" />
              Paused
            </span>
          )}
          {status === 'idle' && (
            <span className="inline-flex items-center gap-1.5 rounded-[3px] border border-line bg-paper px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-ink-muted">
              <span className="h-1.5 w-1.5 rounded-full border border-ink-muted" />
              Standby
            </span>
          )}
        </div>
      </div>

      {/* Address Input + Launch */}
      <form onSubmit={handleSubmit} className="mb-2 flex items-stretch gap-1.5">
        <input
          type="text"
          value={targetUrl}
          onChange={(e) => onTargetUrlChange(e.target.value)}
          placeholder="https://app.example.com/login"
          aria-label="Target website URL"
          className="min-w-0 flex-1 rounded-[3px] border border-line-strong bg-tray px-2.5 py-1.5 font-mono text-[11px] text-ink placeholder:text-ink-muted focus:border-ink"
        />
        <button
          type="submit"
          title="Navigate active tab to URL and start recording"
          className="inline-flex shrink-0 items-center gap-1 rounded-[3px] border border-ink bg-ink px-2.5 py-1.5 text-[11px] font-semibold text-canvas transition-colors hover:bg-ink-soft active:translate-y-px cursor-pointer"
        >
          <span>Launch</span>
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </form>

      {/* Recessed Transport Deck */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-[3px] border border-line bg-tray p-1">
        <div className="flex items-center gap-1">
          {status === 'idle' && (
            <button
              type="button"
              onClick={onStartRecording}
              className="inline-flex items-center gap-1.5 rounded-[2px] border border-rec bg-rec px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-rec-hover active:translate-y-px cursor-pointer"
            >
              <span className="h-2 w-2 rounded-full bg-white" />
              <span>Record Tab</span>
            </button>
          )}

          {status === 'recording' && (
            <>
              <button
                type="button"
                onClick={onPauseRecording}
                className="inline-flex items-center gap-1 rounded-[2px] border border-line-strong bg-paper px-2 py-1 text-[11px] font-medium text-ink transition-colors hover:bg-tray-hover active:translate-y-px cursor-pointer"
              >
                <Pause className="h-3 w-3" />
                <span>Pause</span>
              </button>
              <button
                type="button"
                onClick={onStopRecording}
                className="inline-flex items-center gap-1 rounded-[2px] border border-ink bg-ink px-2 py-1 text-[11px] font-semibold text-canvas transition-colors hover:bg-ink-soft active:translate-y-px cursor-pointer"
              >
                <Square className="h-2.5 w-2.5 fill-current" />
                <span>Stop</span>
              </button>
            </>
          )}

          {status === 'paused' && (
            <>
              <button
                type="button"
                onClick={onResumeRecording}
                className="inline-flex items-center gap-1 rounded-[2px] border border-rec bg-rec px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-rec-hover active:translate-y-px cursor-pointer"
              >
                <Play className="h-3 w-3 fill-current" />
                <span>Resume</span>
              </button>
              <button
                type="button"
                onClick={onStopRecording}
                className="inline-flex items-center gap-1 rounded-[2px] border border-ink bg-ink px-2 py-1 text-[11px] font-semibold text-canvas transition-colors hover:bg-ink-soft active:translate-y-px cursor-pointer"
              >
                <Square className="h-2.5 w-2.5 fill-current" />
                <span>Stop</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleAssertMode}
            disabled={status !== 'recording'}
            aria-pressed={assertMode}
            title="Capture visibility, text, or value assertions without firing page clicks"
            className={`inline-flex items-center gap-1 rounded-[2px] border px-2 py-1 text-[11px] font-medium transition-colors ${
              assertMode
                ? 'border-assert bg-assert text-white hover:bg-assert-hover cursor-pointer'
                : status === 'recording'
                  ? 'border-line-strong bg-paper text-ink hover:bg-tray-hover cursor-pointer'
                  : 'border-transparent bg-transparent text-ink-muted opacity-50 cursor-not-allowed'
            }`}
          >
            <Crosshair className="h-3 w-3" />
            <span>Assert</span>
          </button>

          <button
            type="button"
            onClick={onAddScreenshot}
            title="Insert a full-page screenshot step at this point in the test"
            className="inline-flex items-center gap-1 rounded-[2px] border border-line-strong bg-paper px-2 py-1 text-[11px] font-medium text-ink transition-colors hover:bg-tray-hover active:translate-y-px cursor-pointer"
          >
            <Camera className="h-3 w-3" />
            <span>Shot</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClearSteps}
          disabled={stepCount === 0}
          title="Clear all recorded steps"
          className={`inline-flex items-center gap-1 rounded-[2px] px-2 py-1 text-[11px] font-medium transition-colors ${
            stepCount > 0
              ? 'text-ink-secondary hover:bg-tray-hover hover:text-rec-text cursor-pointer'
              : 'text-ink-muted opacity-40 cursor-not-allowed'
          }`}
        >
          <Trash2 className="h-3 w-3" />
          <span>Clear</span>
        </button>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mt-2 rounded-[3px] border border-rec-border bg-rec-soft px-2.5 py-1.5 text-[11px] font-medium text-rec-text"
        >
          {errorMessage}
        </div>
      )}
    </header>
  );
}
