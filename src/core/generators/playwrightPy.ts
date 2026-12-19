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

function buildLocatorExpr(step: RecordedStep): string {
  const loc: LocatorBundle | undefined = step.locators;
  if (!loc) {
    return 'page.locator("body")';
  }

  let base = 'page';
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

  for (const step of steps) {
    if (step.locators?.inShadowDom) {
      lines.push(
        `    # Shadow DOM: ${step.locators.shadowWarning ?? 'Using CSS fallback selector'}`
      );
    }

    const locator = buildLocatorExpr(step);

    switch (step.type) {
      case 'navigate':
        lines.push(`    page.goto(${quotePythonString(step.url ?? 'about:blank')})`);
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
          lines.push(`    page.keyboard.press(${quotePythonString(step.key ?? 'Enter')})`);
        }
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
