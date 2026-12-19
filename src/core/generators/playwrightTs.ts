import type { GeneratorFn, LocatorBundle, RecordedStep } from '../types/ir';
import { quoteTsString } from '../../utils/stringEscape';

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
    base += `.frameLocator(${quoteTsString(`xpath=${frameXPath}`)})`;
  }

  const selector = resolvePlaywrightSelector(step);
  return `${base}.locator(${quoteTsString(selector)})`;
}

function resolveValueExpr(step: RecordedStep): string {
  if (step.isSensitive) {
    return "process.env.TEST_PASSWORD ?? ''";
  }
  return quoteTsString(step.value ?? '');
}

export const generatePlaywrightTs: GeneratorFn = (steps, options) => {
  const testName = options.testName.trim() || 'Recorded Test Flow';
  const hasMultiWindow = steps.some(
    (s) => s.type === 'openNewTab' || s.type === 'switchWindow' || s.type === 'closeWindow'
  );
  const pageVar = hasMultiWindow ? 'activePage' : 'page';

  const lines: string[] = [
    "import { test, expect } from '@playwright/test';",
    '',
    hasMultiWindow
      ? `test(${quoteTsString(testName)}, async ({ page, context }) => {`
      : `test(${quoteTsString(testName)}, async ({ page }) => {`,
  ];

  if (hasMultiWindow) {
    lines.push('  let activePage = page;');
  }

  if (steps.length === 0) {
    lines.push('  // Record interactions in the browser to generate Playwright steps.');
  }

  for (const step of steps) {
    if (step.locators?.inShadowDom) {
      lines.push(
        `  // Shadow DOM: ${step.locators.shadowWarning ?? 'Using CSS fallback selector'}`
      );
    }

    const locator = buildLocatorExpr(step, pageVar);

    switch (step.type) {
      case 'navigate':
        lines.push(`  await ${pageVar}.goto(${quoteTsString(step.url ?? 'about:blank')});`);
        break;
      case 'goBack':
        lines.push(`  await ${pageVar}.goBack();`);
        break;
      case 'goForward':
        lines.push(`  await ${pageVar}.goForward();`);
        break;
      case 'reload':
        lines.push(`  await ${pageVar}.reload();`);
        break;
      case 'click':
        lines.push(`  await ${locator}.click();`);
        break;
      case 'dblclick':
        lines.push(`  await ${locator}.dblclick();`);
        break;
      case 'fill':
        lines.push(`  await ${locator}.fill(${resolveValueExpr(step)});`);
        break;
      case 'select':
        lines.push(`  await ${locator}.selectOption(${quoteTsString(step.value ?? '')});`);
        break;
      case 'check':
        lines.push(`  await ${locator}.check();`);
        break;
      case 'uncheck':
        lines.push(`  await ${locator}.uncheck();`);
        break;
      case 'press':
        if (step.locators) {
          lines.push(`  await ${locator}.press(${quoteTsString(step.key ?? 'Enter')});`);
        } else {
          lines.push(`  await ${pageVar}.keyboard.press(${quoteTsString(step.key ?? 'Enter')});`);
        }
        break;
      case 'scroll': {
        const x = Math.round(step.scrollX ?? 0);
        const y = Math.round(step.scrollY ?? 0);
        lines.push(
          `  await ${pageVar}.evaluate(({ x, y }) => window.scrollTo(x, y), { x: ${x}, y: ${y} });`
        );
        break;
      }
      case 'screenshot': {
        const filename = step.value?.trim() || 'screenshot.png';
        lines.push(
          `  await ${pageVar}.screenshot({ path: ${quoteTsString(`screenshots/${filename}`)}, fullPage: true });`
        );
        break;
      }
      case 'openNewTab':
        lines.push('  activePage = await context.newPage();');
        lines.push(`  await activePage.goto(${quoteTsString(step.url ?? 'about:blank')});`);
        break;
      case 'switchWindow': {
        const idx = Math.max(0, Math.round(step.windowIndex ?? 0));
        lines.push(`  await expect.poll(() => context.pages().length).toBeGreaterThan(${idx});`);
        lines.push(`  activePage = context.pages()[${idx}] ?? activePage;`);
        lines.push('  await activePage.bringToFront();');
        lines.push("  await activePage.waitForLoadState('domcontentloaded');");
        break;
      }
      case 'closeWindow':
        lines.push('  await activePage.close();');
        lines.push('  activePage = context.pages()[context.pages().length - 1] ?? page;');
        break;
      case 'assertVisible':
        lines.push(`  await expect(${locator}).toBeVisible();`);
        break;
      case 'assertText':
        lines.push(`  await expect(${locator}).toHaveText(${quoteTsString(step.value ?? '')});`);
        break;
      case 'assertValue':
        lines.push(`  await expect(${locator}).toHaveValue(${resolveValueExpr(step)});`);
        break;
    }
  }

  lines.push('});');
  lines.push('');

  return lines.join('\n');
};
