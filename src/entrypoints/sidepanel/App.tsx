import { useCallback, useEffect, useMemo, useState } from 'react';
import { Code2, ListOrdered } from 'lucide-react';
import {
  DEFAULT_SESSION_STATE,
  type RecordedStep,
  type SessionState,
  type TargetFramework,
} from '../../core/types/ir';
import type {
  BackgroundToSidePanelMessage,
  RuntimeResponse,
  SidePanelToBackgroundMessage,
} from '../../core/types/messages';
import { subscribeSessionState } from '../../core/storage/sessionStore';
import { generateCode } from '../../core/generators';
import { generateProjectBundle } from '../../core/generators/project';
import { ControlBar } from './components/ControlBar';
import { StepList } from './components/StepList';
import { CodePreview } from './components/CodePreview';
import { LocatorModal } from './components/LocatorModal';

type ActiveTab = 'steps' | 'code';

async function sendBackgroundCommand(
  message: SidePanelToBackgroundMessage
): Promise<RuntimeResponse> {
  try {
    const response = (await chrome.runtime.sendMessage(message)) as RuntimeResponse | undefined;
    if (response && typeof response === 'object' && 'ok' in response) {
      return response;
    }
    return { ok: false, error: 'No response from background service worker.' };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to communicate with background worker.',
    };
  }
}

export function App() {
  const [session, setSession] = useState<SessionState>(DEFAULT_SESSION_STATE);
  const [targetUrl, setTargetUrl] = useState('');
  const [activeTab, setActiveTab] = useState<ActiveTab>('steps');
  const [framework, setFramework] = useState<TargetFramework>('playwright-ts');
  const [testName, setTestName] = useState('Recorded Test Flow');
  const [editingStep, setEditingStep] = useState<RecordedStep | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const applyState = useCallback((next: SessionState) => {
    setSession(next);
    setTargetUrl((prev) => (prev.length === 0 && next.targetUrl ? next.targetUrl : prev));
  }, []);

  useEffect(() => {
    void sendBackgroundCommand({ type: 'GET_STATE' }).then((res) => {
      if (res.ok) {
        applyState(res.state);
      }
    });

    const unsubscribeStorage = subscribeSessionState((nextState) => {
      applyState(nextState);
    });

    const handleRuntimeMessage = (msg: unknown) => {
      if (
        msg &&
        typeof msg === 'object' &&
        'type' in msg &&
        (msg as BackgroundToSidePanelMessage).type === 'STATE_UPDATED'
      ) {
        applyState((msg as BackgroundToSidePanelMessage).state);
      }
    };

    chrome.runtime.onMessage.addListener(handleRuntimeMessage);
    return () => {
      unsubscribeStorage();
      chrome.runtime.onMessage.removeListener(handleRuntimeMessage);
    };
  }, [applyState]);

  const dispatchCommand = useCallback(
    async (message: SidePanelToBackgroundMessage) => {
      setErrorMessage(null);
      const res = await sendBackgroundCommand(message);
      if (res.ok) {
        applyState(res.state);
      } else {
        setErrorMessage(res.error);
      }
    },
    [applyState]
  );

  const generatedCode = useMemo(
    () => generateCode(framework, session.steps, { testName }),
    [framework, session.steps, testName]
  );

  const projectBundle = useMemo(
    () => generateProjectBundle(framework, session.steps, { testName }),
    [framework, session.steps, testName]
  );

  const handleOpenAndRecord = () => {
    void dispatchCommand({ type: 'OPEN_AND_RECORD', url: targetUrl });
  };

  const handleStartRecording = () => {
    void dispatchCommand({ type: 'START_RECORDING' });
  };

  const handlePauseRecording = () => {
    void dispatchCommand({ type: 'PAUSE_RECORDING' });
  };

  const handleResumeRecording = () => {
    void dispatchCommand({ type: 'RESUME_RECORDING' });
  };

  const handleStopRecording = () => {
    void dispatchCommand({ type: 'STOP_RECORDING' });
  };

  const handleToggleAssertMode = () => {
    void dispatchCommand({ type: 'SET_ASSERT_MODE', enabled: !session.assertMode });
  };

  const handleAddScreenshot = () => {
    void dispatchCommand({ type: 'ADD_SCREENSHOT_STEP' });
  };

  const handleClearSteps = () => {
    setEditingStep(null);
    void dispatchCommand({ type: 'CLEAR_STEPS' });
  };

  const handleDeleteStep = (stepId: string) => {
    if (editingStep?.id === stepId) {
      setEditingStep(null);
    }
    void dispatchCommand({ type: 'DELETE_STEP', stepId });
  };

  const handleReorderStep = (fromIndex: number, toIndex: number) => {
    void dispatchCommand({ type: 'REORDER_STEPS', fromIndex, toIndex });
  };

  const handleSaveStep = (updatedStep: RecordedStep) => {
    setEditingStep(null);
    void dispatchCommand({ type: 'UPDATE_STEP', step: updatedStep });
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-canvas text-ink">
      <ControlBar
        status={session.status}
        assertMode={session.assertMode}
        targetUrl={targetUrl}
        stepCount={session.steps.length}
        errorMessage={errorMessage}
        onTargetUrlChange={setTargetUrl}
        onOpenAndRecord={handleOpenAndRecord}
        onStartRecording={handleStartRecording}
        onPauseRecording={handlePauseRecording}
        onResumeRecording={handleResumeRecording}
        onStopRecording={handleStopRecording}
        onToggleAssertMode={handleToggleAssertMode}
        onAddScreenshot={handleAddScreenshot}
        onClearSteps={handleClearSteps}
      />

      {/* Hairline Workspace Tabs */}
      <nav
        aria-label="Workspace views"
        role="tablist"
        className="flex shrink-0 border-b border-line bg-paper px-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'steps'}
          onClick={() => setActiveTab('steps')}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'steps'
              ? 'border-ink text-ink'
              : 'border-transparent text-ink-muted hover:text-ink'
          }`}
        >
          <ListOrdered className="h-3.5 w-3.5" />
          <span>Steps</span>
          <span className="rounded-[2px] border border-line bg-canvas px-1.5 font-mono text-[10px] font-medium tabular-nums text-ink-secondary">
            {session.steps.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'code'}
          onClick={() => setActiveTab('code')}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === 'code'
              ? 'border-ink text-ink'
              : 'border-transparent text-ink-muted hover:text-ink'
          }`}
        >
          <Code2 className="h-3.5 w-3.5" />
          <span>Code</span>
        </button>
      </nav>

      {/* Active Workspace Pane */}
      <main className="min-h-0 flex-1 overflow-y-auto bg-canvas">
        {activeTab === 'steps' ? (
          <StepList
            steps={session.steps}
            onStartRecording={handleStartRecording}
            onEditStep={setEditingStep}
            onDeleteStep={handleDeleteStep}
            onReorderStep={handleReorderStep}
          />
        ) : (
          <CodePreview
            framework={framework}
            testName={testName}
            code={generatedCode}
            projectBundle={projectBundle}
            steps={session.steps}
            onFrameworkChange={setFramework}
            onTestNameChange={setTestName}
          />
        )}
      </main>

      <LocatorModal
        step={editingStep}
        onClose={() => setEditingStep(null)}
        onSave={handleSaveStep}
      />
    </div>
  );
}
