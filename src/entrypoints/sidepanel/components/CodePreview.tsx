import { useEffect, useMemo, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { java } from '@codemirror/lang-java';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView } from '@codemirror/view';
import type { Extension } from '@codemirror/state';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  FileJson,
  FolderArchive,
  FolderOpen,
  Layers,
} from 'lucide-react';
import type { RecordedStep, TargetFramework } from '../../../core/types/ir';
import { FRAMEWORK_LIST, FRAMEWORK_REGISTRY } from '../../../core/generators';
import type {
  FileLanguage,
  GeneratedProjectBundle,
  ProjectLayer,
} from '../../../core/generators/project';
import {
  downloadGeneratedScript,
  downloadIrJson,
  downloadProjectZip,
} from '../../../utils/download';

export type CodeOutputMode = 'project' | 'single';

export interface CodePreviewProps {
  framework: TargetFramework;
  testName: string;
  code: string;
  projectBundle: GeneratedProjectBundle;
  steps: readonly RecordedStep[];
  onFrameworkChange: (framework: TargetFramework) => void;
  onTestNameChange: (name: string) => void;
}

const WARM_CARBON_CHROME = EditorView.theme({
  '&': {
    backgroundColor: '#070708',
    color: '#ebe7dc',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  },
  '.cm-gutters': {
    backgroundColor: '#0d0d0f',
    color: '#636058',
    borderRight: '1px solid #232327',
  },
  '.cm-selectionBackground, ::selection': {
    backgroundColor: '#2d2b26 !important',
  },
  '.cm-content': {
    padding: '8px 0',
  },
});

const LAYER_TAG: Record<ProjectLayer, { label: string; className: string }> = {
  gherkin: {
    label: 'L1 GHERKIN',
    className: 'border-assert-border bg-assert-soft text-assert-text',
  },
  workflow: {
    label: 'L2 FLOW',
    className: 'border-line-strong bg-canvas text-ink',
  },
  actions: {
    label: 'L2 ACTION',
    className: 'border-line bg-paper text-ink-secondary',
  },
  locators: {
    label: 'L3 XPATH',
    className: 'border-warn-border bg-warn-soft text-warn',
  },
  config: {
    label: 'CONFIG',
    className: 'border-line bg-tray text-ink-muted',
  },
  docs: {
    label: 'DOCS',
    className: 'border-line bg-tray text-ink-muted',
  },
};

function getExtensionsForLanguage(lang: FileLanguage): Extension[] {
  switch (lang) {
    case 'typescript':
      return [WARM_CARBON_CHROME, javascript({ typescript: true })];
    case 'json':
      return [WARM_CARBON_CHROME, javascript()];
    case 'python':
      return [WARM_CARBON_CHROME, python()];
    case 'java':
      return [WARM_CARBON_CHROME, java()];
    default:
      return [WARM_CARBON_CHROME];
  }
}

function getExtensionsForFramework(framework: TargetFramework): Extension[] {
  const language = FRAMEWORK_REGISTRY[framework].language;
  switch (language) {
    case 'typescript':
      return [WARM_CARBON_CHROME, javascript({ typescript: true })];
    case 'python':
      return [WARM_CARBON_CHROME, python()];
    case 'java':
      return [WARM_CARBON_CHROME, java()];
    case 'robot':
      return [WARM_CARBON_CHROME];
  }
}

export function CodePreview({
  framework,
  testName,
  code,
  projectBundle,
  steps,
  onFrameworkChange,
  onTestNameChange,
}: CodePreviewProps) {
  const [outputMode, setOutputMode] = useState<CodeOutputMode>('project');
  const [selectedPath, setSelectedPath] = useState<string>('');
  const [treeExpanded, setTreeExpanded] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const exists = projectBundle.files.some((f) => f.path === selectedPath);
    if (!exists) {
      setSelectedPath(projectBundle.files[0]?.path ?? '');
    }
  }, [projectBundle, selectedPath]);

  const activeFile = useMemo(
    () =>
      projectBundle.files.find((f) => f.path === selectedPath) ??
      projectBundle.files[0] ??
      null,
    [projectBundle, selectedPath]
  );

  const displayedContent = outputMode === 'project' ? (activeFile?.content ?? '') : code;

  const extensions = useMemo(() => {
    if (outputMode === 'project' && activeFile) {
      return getExtensionsForLanguage(activeFile.language);
    }
    return getExtensionsForFramework(framework);
  }, [outputMode, activeFile, framework]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(displayedContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = displayedContent;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownloadPrimary = () => {
    if (outputMode === 'project') {
      downloadProjectZip(projectBundle);
    } else {
      downloadGeneratedScript(code, testName, framework);
    }
  };

  const handleExportIr = () => {
    downloadIrJson(steps, testName);
  };

  return (
    <div className="flex h-full flex-col overflow-hidden bg-canvas">
      {/* Configuration & Export Controls */}
      <div className="shrink-0 space-y-2 border-b border-line bg-canvas px-3 py-2.5">
        {/* Output Mode Switch */}
        <div className="flex items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Export structure mode"
            className="inline-flex rounded-[3px] border border-line bg-tray p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={outputMode === 'project'}
              onClick={() => setOutputMode('project')}
              className={`inline-flex items-center gap-1 rounded-[2px] px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                outputMode === 'project'
                  ? 'bg-paper text-ink border border-line-strong'
                  : 'border border-transparent text-ink-secondary hover:text-ink'
              }`}
            >
              <Layers className="h-3 w-3" />
              <span>3-Layer Project</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={outputMode === 'single'}
              onClick={() => setOutputMode('single')}
              className={`inline-flex items-center gap-1 rounded-[2px] px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                outputMode === 'single'
                  ? 'bg-paper text-ink border border-line-strong'
                  : 'border border-transparent text-ink-secondary hover:text-ink'
              }`}
            >
              <FileCode2 className="h-3 w-3" />
              <span>Single File</span>
            </button>
          </div>

          {outputMode === 'project' && (
            <span className="font-mono text-[10px] font-medium tabular-nums text-ink-muted">
              {projectBundle.files.length} FILES
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label
              htmlFor="framework-select"
              className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted"
            >
              Framework
            </label>
            <select
              id="framework-select"
              value={framework}
              onChange={(e) => onFrameworkChange(e.target.value as TargetFramework)}
              className="w-full rounded-[3px] border border-line-strong bg-paper px-2 py-1.5 text-xs text-ink focus:border-ink"
            >
              {FRAMEWORK_LIST.map((fw) => (
                <option key={fw.id} value={fw.id}>
                  {fw.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="test-name-input"
              className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted"
            >
              Suite Name
            </label>
            <input
              id="test-name-input"
              type="text"
              value={testName}
              onChange={(e) => onTestNameChange(e.target.value)}
              placeholder="Checkout Smoke Flow"
              className="w-full rounded-[3px] border border-line-strong bg-paper px-2 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-ink"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleDownloadPrimary}
            className="inline-flex items-center gap-1.5 rounded-[3px] border border-ink bg-ink px-2.5 py-1.5 text-[11px] font-semibold text-canvas transition-colors hover:bg-ink-soft active:translate-y-px cursor-pointer"
          >
            {outputMode === 'project' ? (
              <>
                <FolderArchive className="h-3.5 w-3.5" />
                <span>Download .zip</span>
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                <span>Download Script</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-[3px] border border-line-strong bg-paper px-2.5 py-1.5 text-[11px] font-medium text-ink transition-colors hover:bg-tray active:translate-y-px cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-assert-text" />
                <span className="text-assert-text">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-ink-secondary" />
                <span>{outputMode === 'project' ? 'Copy File' : 'Copy'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleExportIr}
            className="inline-flex items-center gap-1.5 rounded-[3px] border border-line-strong bg-paper px-2.5 py-1.5 text-[11px] font-medium text-ink-secondary transition-colors hover:bg-tray hover:text-ink active:translate-y-px cursor-pointer"
          >
            <FileJson className="h-3.5 w-3.5" />
            <span>IR JSON</span>
          </button>
        </div>
      </div>

      {/* Collapsible 3-Layer File Tree */}
      {outputMode === 'project' && (
        <div className="shrink-0 border-b border-line bg-paper">
          <button
            type="button"
            onClick={() => setTreeExpanded((prev) => !prev)}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[11px] font-medium text-ink hover:bg-canvas cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5 truncate font-mono">
              {treeExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
              )}
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-ink-secondary" />
              <span className="truncate font-semibold">{projectBundle.rootDir}/</span>
            </span>
            <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-ink-muted">
              {treeExpanded ? 'Hide' : 'Show'}
            </span>
          </button>

          {treeExpanded && (
            <ul
              aria-label="Generated project files"
              className="max-h-40 divide-y divide-line/60 overflow-y-auto border-t border-line px-1.5 py-1"
            >
              {projectBundle.files.map((file) => {
                const isSelected = activeFile?.path === file.path;
                const tag = LAYER_TAG[file.layer];
                return (
                  <li key={file.path}>
                    <button
                      type="button"
                      onClick={() => setSelectedPath(file.path)}
                      className={`flex w-full items-center justify-between gap-2 rounded-[2px] px-2 py-1 text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-ink text-canvas'
                          : 'text-ink hover:bg-tray-hover'
                      }`}
                    >
                      <span className="truncate font-mono text-[11px]">{file.path}</span>
                      <span
                        className={`shrink-0 rounded-[2px] border px-1 py-0.2 font-mono text-[9px] font-semibold tracking-tight ${
                          isSelected
                            ? 'border-canvas/30 bg-canvas/10 text-canvas'
                            : tag.className
                        }`}
                      >
                        {tag.label}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Active File Strip Above Code Viewport */}
      {outputMode === 'project' && activeFile && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-code-line bg-code-bar px-3 py-1.5">
          <span className="truncate font-mono text-[11px] font-medium text-[#ebe7dc]">
            {activeFile.path}
          </span>
          <span
            className="truncate text-[10px] text-[#9f998c]"
            title={activeFile.description}
          >
            {activeFile.description}
          </span>
        </div>
      )}

      {/* Recessed Warm Carbon Code Display */}
      <div className="min-h-0 flex-1 overflow-auto bg-code-bg">
        <CodeMirror
          value={displayedContent}
          height="100%"
          theme={oneDark}
          extensions={extensions}
          readOnly
          editable={false}
          basicSetup={{
            lineNumbers: true,
            highlightActiveLine: false,
            highlightActiveLineGutter: false,
            foldGutter: true,
            autocompletion: false,
          }}
          className="h-full text-xs"
        />
      </div>
    </div>
  );
}
