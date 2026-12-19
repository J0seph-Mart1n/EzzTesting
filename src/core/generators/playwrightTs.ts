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

function buildLocatorExpr(step: RecordedStep): string {
  const loc: LocatorBundle | undefined = step.locators;
  if (!loc) {
    return 'page.locator("body")';
  }

  let base = 'page';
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
  const lines: string[] = [
    "import { test, expect } from '@playwright/test';",
    '',
    `test(${quoteTsString(testName)}, async ({ page }) => {`,
  ];

  if (steps.length === 0) {
    lines.push('  // Record interactions in the browser to generate Playwright steps.');
  }

  for (const step of steps) {
    if (step.locators?.inShadowDom) {
      lines.push(
        `  // Shadow DOM: ${step.locators.shadowWarning ?? 'Using CSS fallback selector'}`
      );
    }

    const locator = buildLocatorExpr(step);

    switch (step.type) {
      case 'navigate':
        lines.push(`  await page.goto(${quoteTsString(step.url ?? 'about:blank')});`);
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
          lines.push(`  await page.keyboard.press(${quoteTsString(step.key ?? 'Enter')});`);
        }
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
