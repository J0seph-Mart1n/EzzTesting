import type { GeneratorFn, LocatorBundle, RecordedStep } from '../types/ir';
import { quotePythonString, toPythonIdentifier } from '../../utils/stringEscape';

function resolvePlaywrightSelector(step: RecordedStep): string {
  const loc = step.locators;
  if (!loc) {
    return 'body';
  }
  if (loc.inShadowDom) {
    return loc.css;
  }
  if (step.preferredStrategy === 'aria' && loc.aria) {
    return loc.aria;
  }
  if (step.preferredStrategy === 'css') {
    return `css=${loc.css}`;
  }
  return `xpath=${loc.xpath}`;
}

function buildLocatorExpr(step: RecordedStep, pageVar: string): string {
  const loc: LocatorBundle | undefined = step.locators;
  if (!loc) {
    return `${pageVar}.locator("body")`;
  }

  let base = pageVar;
  for (const frameXPath of loc.frameXPaths) {
    base += `.frame_locator(${quotePythonString(`xpath=${frameXPath}`)})`;
  }

  const selector = resolvePlaywrightSelector(step);
  return `${base}.locator(${quotePythonString(selector)})`;
}

function resolveValueExpr(step: RecordedStep): string {
  if (step.isSensitive) {
    return 'os.environ["TEST_PASSWORD"]';
  }
  return quotePythonString(step.value ?? '');
}

export const generatePlaywrightPy: GeneratorFn = (steps, options) => {
  const fnName = toPythonIdentifier(options.testName, 'recorded_flow');
  const hasSensitive = steps.some((step) => step.isSensitive);
  const hasMultiWindow = steps.some(
    (s) => s.type === 'openNewTab' || s.type === 'switchWindow' || s.type === 'closeWindow'
  );
  const pageVar = hasMultiWindow ? 'active_page' : 'page';

  const lines: string[] = [];
  if (hasSensitive) {
    lines.push('import os');
  }
  lines.push('from playwright.sync_api import Page, expect');
  lines.push('');
  lines.push('');
  lines.push(`def test_${fnName}(page: Page) -> None:`);

  if (steps.length === 0) {
    lines.push('    # Record interactions in the browser to generate Playwright steps.');
    lines.push('    pass');
    lines.push('');
    return lines.join('\n');
  }

  if (hasMultiWindow) {
    lines.push('    context = page.context');
    lines.push('    active_page = page');
  }

  for (const step of steps) {
    if (step.locators?.inShadowDom) {
      lines.push(
        `    # Shadow DOM: ${step.locators.shadowWarning ?? 'Using CSS fallback selector'}`
      );
    }

    const locator = buildLocatorExpr(step, pageVar);

    switch (step.type) {
      case 'navigate':
        lines.push(`    ${pageVar}.goto(${quotePythonString(step.url ?? 'about:blank')})`);
        break;
      case 'goBack':
        lines.push(`    ${pageVar}.go_back()`);
        break;
      case 'goForward':
        lines.push(`    ${pageVar}.go_forward()`);
        break;
      case 'reload':
        lines.push(`    ${pageVar}.reload()`);
        break;
      case 'click':
        lines.push(`    ${locator}.click()`);
        break;
      case 'dblclick':
        lines.push(`    ${locator}.dblclick()`);
        break;
      case 'fill':
        lines.push(`    ${locator}.fill(${resolveValueExpr(step)})`);
        break;
      case 'select':
        lines.push(`    ${locator}.select_option(${quotePythonString(step.value ?? '')})`);
        break;
      case 'check':
        lines.push(`    ${locator}.check()`);
        break;
      case 'uncheck':
        lines.push(`    ${locator}.uncheck()`);
        break;
      case 'press':
        if (step.locators) {
          lines.push(`    ${locator}.press(${quotePythonString(step.key ?? 'Enter')})`);
        } else {
          lines.push(`    ${pageVar}.keyboard.press(${quotePythonString(step.key ?? 'Enter')})`);
        }
        break;
      case 'scroll': {
        const x = Math.round(step.scrollX ?? 0);
        const y = Math.round(step.scrollY ?? 0);
        lines.push(`    ${pageVar}.evaluate("([x, y]) => window.scrollTo(x, y)", [${x}, ${y}])`);
        break;
      }
      case 'screenshot': {
        const filename = step.value?.trim() || 'screenshot.png';
        lines.push(
          `    ${pageVar}.screenshot(path=${quotePythonString(`screenshots/${filename}`)}, full_page=True)`
        );
        break;
      }
      case 'openNewTab':
        lines.push('    active_page = context.new_page()');
        lines.push(`    active_page.goto(${quotePythonString(step.url ?? 'about:blank')})`);
        break;
      case 'switchWindow': {
        const idx = Math.max(0, Math.round(step.windowIndex ?? 0));
        lines.push(`    while len(context.pages) <= ${idx}:`);
        lines.push('        context.wait_for_event("page")');
        lines.push(`    active_page = context.pages[${idx}]`);
        lines.push('    active_page.bring_to_front()');
        lines.push('    active_page.wait_for_load_state("domcontentloaded")');
        break;
      }
      case 'closeWindow':
        lines.push('    active_page.close()');
        lines.push('    if context.pages:');
        lines.push('        active_page = context.pages[-1]');
        break;
      case 'assertVisible':
        lines.push(`    expect(${locator}).to_be_visible()`);
        break;
      case 'assertText':
        lines.push(`    expect(${locator}).to_have_text(${quotePythonString(step.value ?? '')})`);
        break;
      case 'assertValue':
        lines.push(`    expect(${locator}).to_have_value(${resolveValueExpr(step)})`);
        break;
    }
  }

  lines.push('');
  return lines.join('\n');
};
