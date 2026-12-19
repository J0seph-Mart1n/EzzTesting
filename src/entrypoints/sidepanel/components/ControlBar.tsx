import React from 'react';
import {
  Circle,
  Crosshair,
  ExternalLink,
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
  onClearSteps: () => void;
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
  onClearSteps,
}: ControlBarProps) {
  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onOpenAndRecord();
  };

  return (
    <header className="shrink-0 border-b border-slate-800 bg-slate-900/90 px-3 py-2.5">
      {/* Header Row: Brand + Live Status */}
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-indigo-500/20 ring-1 ring-indigo-500/40">
            <Circle className="h-3.5 w-3.5 fill-indigo-400 text-indigo-400" />
          </div>
          <h1 className="truncate text-sm font-semibold tracking-tight text-slate-100">
            EzzTesting Recorder
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {status === 'recording' && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-300 ring-1 ring-rose-500/30"
              role="status"
            >
              <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
              {assertMode ? 'Assert' : 'Recording'}
            </span>
          )}
          {status === 'paused' && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300 ring-1 ring-amber-500/30"
              role="status"
            >
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              Paused
            </span>
          )}
          {status === 'idle' && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-400 ring-1 ring-slate-700"
              role="status"
            >
              <span className="h-2 w-2 rounded-full bg-slate-500" />
              Idle
            </span>
          )}
        </div>
      </div>

      {/* URL Launch Form */}
      <form onSubmit={handleSubmit} className="mb-2 flex items-center gap-1.5">
        <input
          type="text"
          value={targetUrl}
          onChange={(e) => onTargetUrlChange(e.target.value)}
          placeholder="https://example.com"
          aria-label="Target website URL"
          className="min-w-0 flex-1 rounded-md border border-slate-700/80 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
        <button
          type="submit"
          title="Open URL in active tab and start recording"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white shadow-sm transition hover:bg-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-400 cursor-pointer"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          <span>Open &amp; Record</span>
        </button>
      </form>

      {/* Recorder Transport Controls */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          {status === 'idle' && (
            <button
              type="button"
              onClick={onStartRecording}
              className="inline-flex items-center gap-1.5 rounded-md bg-rose-600 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-400 cursor-pointer"
            >
              <Circle className="h-3 w-3 fill-current" />
              <span>Record Tab</span>
            </button>
          )}

          {status === 'recording' && (
            <>
              <button
                type="button"
                onClick={onPauseRecording}
                className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-xs font-medium text-amber-200 transition hover:bg-amber-500/25 cursor-pointer"
              >
                <Pause className="h-3.5 w-3.5" />
                <span>Pause</span>
              </button>
              <button
                type="button"
                onClick={onStopRecording}
                className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-xs font-medium text-slate-200 ring-1 ring-slate-700 transition hover:bg-slate-700 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current text-rose-400" />
                <span>Stop</span>
              </button>
            </>
          )}

          {status === 'paused' && (
            <>
              <button
                type="button"
                onClick={onResumeRecording}
                className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-rose-500 cursor-pointer"
              >
                <Play className="h-3 w-3 fill-current" />
                <span>Resume</span>
              </button>
              <button
                type="button"
                onClick={onStopRecording}
                className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-1 text-xs font-medium text-slate-200 ring-1 ring-slate-700 transition hover:bg-slate-700 cursor-pointer"
              >
                <Square className="h-3 w-3 fill-current text-rose-400" />
                <span>Stop</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onToggleAssertMode}
            disabled={status !== 'recording'}
            aria-pressed={assertMode}
            title="Click elements on the page to record visibility/text assertions without triggering clicks"
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
              assertMode
                ? 'bg-emerald-600 text-white shadow-sm ring-1 ring-emerald-400/50 cursor-pointer'
                : status === 'recording'
                  ? 'border border-slate-700 bg-slate-800/80 text-slate-300 hover:bg-slate-700 cursor-pointer'
                  : 'border border-slate-800 bg-slate-900 text-slate-600 cursor-not-allowed'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span>Assert</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClearSteps}
          disabled={stepCount === 0}
          title="Clear all recorded steps"
          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
            stepCount > 0
              ? 'text-slate-400 hover:bg-slate-800 hover:text-rose-300 cursor-pointer'
              : 'text-slate-600 cursor-not-allowed'
          }`}
        >
          <Trash2 className="h-3.5 w-3.5" />
          <span>Clear</span>
        </button>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mt-2 rounded-md border border-rose-500/40 bg-rose-950/60 px-2.5 py-1.5 text-[11px] text-rose-200"
        >
          {errorMessage}
        </div>
      )}
    </header>
  );
}
