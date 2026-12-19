import type { RecordedStep, TargetFramework } from '../core/types/ir';
import type { GeneratedProjectBundle } from '../core/generators/project';
import { createZipArchive } from './zipBuilder';

export const FRAMEWORK_EXTENSIONS: Record<TargetFramework, string> = {
  'playwright-ts': '.spec.ts',
  'playwright-py': '_test.py',
  'selenium-py': '_selenium_test.py',
  'selenium-java': 'Test.java',
  'robot-browser': '_browser.robot',
  'robot-selenium': '_selenium.robot',
};

export const FRAMEWORK_MIME_TYPES: Record<TargetFramework, string> = {
  'playwright-ts': 'text/typescript;charset=utf-8',
  'playwright-py': 'text/x-python;charset=utf-8',
  'selenium-py': 'text/x-python;charset=utf-8',
  'selenium-java': 'text/x-java-source;charset=utf-8',
  'robot-browser': 'text/plain;charset=utf-8',
  'robot-selenium': 'text/plain;charset=utf-8',
};

export function sanitizeFilename(name: string, fallback = 'recorded_test'): string {
  const cleaned = name
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned.length > 0 ? cleaned : fallback;
}

export function buildScriptFilename(testName: string, framework: TargetFramework): string {
  const ext = FRAMEWORK_EXTENSIONS[framework];
  if (framework === 'selenium-java') {
    const parts = testName
      .trim()
      .split(/[^a-zA-Z0-9]+/)
      .filter(Boolean);
    const pascal =
      parts.length > 0
        ? parts.map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join('')
        : 'RecordedFlow';
    return `${/^[0-9]/.test(pascal) ? `Test${pascal}` : pascal}${ext}`;
  }
  return `${sanitizeFilename(testName)}${ext}`;
}

export function triggerTextDownload(
  content: string,
  filename: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadGeneratedScript(
  content: string,
  testName: string,
  framework: TargetFramework
): void {
  const filename = buildScriptFilename(testName, framework);
  const mimeType = FRAMEWORK_MIME_TYPES[framework];
  triggerTextDownload(content, filename, mimeType);
}

export function downloadIrJson(steps: readonly RecordedStep[], testName: string): void {
  const payload = JSON.stringify(
    {
      schemaVersion: 1,
      testName,
      exportedAt: new Date().toISOString(),
      steps,
    },
    null,
    2
  );
  const filename = `${sanitizeFilename(testName)}.ir.json`;
  triggerTextDownload(payload, filename, 'application/json;charset=utf-8');
}

export function downloadProjectZip(bundle: GeneratedProjectBundle): void {
  const entries = bundle.files.map((file) => ({
    path: `${bundle.rootDir}/${file.path}`,
    content: file.content,
  }));
  const zipBytes = createZipArchive(entries);
  const arrayBuffer = zipBytes.buffer.slice(
    zipBytes.byteOffset,
    zipBytes.byteOffset + zipBytes.byteLength
  ) as ArrayBuffer;
  const blob = new Blob([arrayBuffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${bundle.rootDir}.zip`;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
