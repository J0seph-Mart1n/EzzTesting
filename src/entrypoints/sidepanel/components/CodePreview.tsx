import { useEffect, useMemo, useState } from 'react';
import CodeMirror from '@uiw/react-codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { java } from '@codemirror/lang-java';
import { oneDark } from '@codemirror/theme-one-dark';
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

const LAYER_BADGE: Record<ProjectLayer, { label: string; className: string }> = {
  gherkin: {
    label: 'L1 Gherkin',
    className: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
  },
  workflow: {
    label: 'L2 Workflow',
    className: 'bg-indigo-500/15 text-indigo-300 ring-indigo-500/30',
  },
  actions: {
    label: 'L2 Actions',
    className: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
  },
  locators: {
    label: 'L3 Locators',
    className: 'bg-amber-500/15 text-amber-300 ring-amber-500/30',
  },
  config: {
    label: 'Config',
    className: 'bg-slate-700/60 text-slate-300 ring-slate-600/50',
  },
  docs: {
    label: 'Docs',
    className: 'bg-purple-500/15 text-purple-300 ring-purple-500/30',
  },
};

function getExtensionsForLanguage(lang: FileLanguage): Extension[] {
  switch (lang) {
    case 'typescript':
      return [javascript({ typescript: true })];
    case 'json':
      return [javascript()];
    case 'python':
      return [python()];
    case 'java':
      return [java()];
    default:
      return [];
  }
}

function getExtensionsForFramework(framework: TargetFramework): Extension[] {
  const language = FRAMEWORK_REGISTRY[framework].language;
  switch (language) {
    case 'typescript':
      return [javascript({ typescript: true })];
    case 'python':
      return [python()];
    case 'java':
      return [java()];
    case 'robot':
      return [];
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

  // Keep selected file valid whenever framework / testName / steps regenerate the bundle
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
    <div className="flex h-full flex-col overflow-hidden">
      {/* Framework, Mode & Export Toolbar */}
      <div className="shrink-0 space-y-2 border-b border-slate-800 bg-slate-900/60 px-3 py-2.5">
        {/* Output Mode Switch */}
        <div className="flex items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Export structure mode"
            className="inline-flex rounded-md border border-slate-700/80 bg-slate-950 p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={outputMode === 'project'}
              onClick={() => setOutputMode('project')}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                outputMode === 'project'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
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
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                outputMode === 'single'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FileCode2 className="h-3 w-3" />
              <span>Single File</span>
            </button>
          </div>

          {outputMode === 'project' && (
            <span className="font-mono text-[10px] text-slate-400">
              {projectBundle.files.length} files
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label
              htmlFor="framework-select"
              className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400"
            >
              Target Framework
            </label>
            <select
              id="framework-select"
              value={framework}
              onChange={(e) => onFrameworkChange(e.target.value as TargetFramework)}
              className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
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
              className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-slate-400"
            >
              Test / Suite Name
            </label>
            <input
              id="test-name-input"
              type="text"
              value={testName}
              onChange={(e) => onTestNameChange(e.target.value)}
              placeholder="Recorded Test Flow"
              className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleDownloadPrimary}
            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-500 cursor-pointer"
          >
            {outputMode === 'project' ? (
              <>
                <FolderArchive className="h-3.5 w-3.5" />
                <span>Download Project (.zip)</span>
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
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-100 ring-1 ring-slate-700 transition hover:bg-slate-700 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-300">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-slate-300" />
                <span>{outputMode === 'project' ? 'Copy File' : 'Copy'}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleExportIr}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
          >
            <FileJson className="h-3.5 w-3.5 text-amber-400" />
            <span>Export IR</span>
          </button>
        </div>
      </div>

      {/* Collapsible 3-Layer File Tree Explorer */}
      {outputMode === 'project' && (
        <div className="shrink-0 border-b border-slate-800 bg-slate-950/90">
          <button
            type="button"
            onClick={() => setTreeExpanded((prev) => !prev)}
            className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[11px] font-medium text-slate-300 hover:bg-slate-900 cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5 truncate font-mono">
              {treeExpanded ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              )}
              <FolderOpen className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
              <span className="truncate">{projectBundle.rootDir}/</span>
            </span>
            <span className="shrink-0 text-[10px] text-slate-500">
              {treeExpanded ? 'Hide tree' : 'Show tree'}
            </span>
          </button>

          {treeExpanded && (
            <ul
              aria-label="Generated project files"
              className="max-h-40 divide-y divide-slate-900 overflow-y-auto border-t border-slate-800/80 px-1.5 py-1"
            >
              {projectBundle.files.map((file) => {
                const isSelected = activeFile?.path === file.path;
                const badge = LAYER_BADGE[file.layer];
                return (
                  <li key={file.path}>
                    <button
                      type="button"
                      onClick={() => setSelectedPath(file.path)}
                      className={`flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left transition cursor-pointer ${
                        isSelected
                          ? 'bg-indigo-600/20 text-indigo-200 ring-1 ring-indigo-500/40'
                          : 'text-slate-300 hover:bg-slate-900'
                      }`}
                    >
                      <span className="truncate font-mono text-[11px]">{file.path}</span>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.2 font-mono text-[9px] font-semibold ring-1 ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Active File Sub-header in Project Mode */}
      {outputMode === 'project' && activeFile && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-slate-900 px-3 py-1.5">
          <span className="truncate font-mono text-[11px] font-medium text-slate-200">
            {activeFile.path}
          </span>
          <span className="truncate text-[10px] text-slate-400" title={activeFile.description}>
            {activeFile.description}
          </span>
        </div>
      )}

      {/* CodeMirror 6 Read-Only Syntax Highlighted Viewer */}
      <div className="min-h-0 flex-1 overflow-auto bg-[#282c34]">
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
