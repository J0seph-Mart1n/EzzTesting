import type { GeneratorOptions, RecordedStep } from '../../types/ir';
import { quoteTsString } from '../../../utils/stringEscape';
import {
  buildSemanticProjectModel,
  type GeneratedProjectBundle,
  type GeneratedProjectFile,
  type LocatorSymbol,
  type PageModel,
  type SemanticStep,
} from './semanticModel';

function resolvePlaywrightSelector(symbol: LocatorSymbol): string {
  const loc = symbol.locators;
  if (loc.inShadowDom) {
    return loc.css;
  }
  if (symbol.preferredStrategy === 'aria' && loc.aria) {
    return loc.aria;
  }
  if (symbol.preferredStrategy === 'css') {
    return `css=${loc.css}`;
  }
  return `xpath=${loc.xpath}`;
}

function buildLocatorsFile(page: PageModel): GeneratedProjectFile {
  const lines: string[] = [
    `// Layer 3 — Locator repository for ${page.humanName}`,
    'export interface ElementLocator {',
    '  readonly selector: string;',
    '  readonly frameXPaths: readonly string[];',
    '  readonly inShadowDom: boolean;',
    '}',
    '',
    `export const ${page.pascalName}Locators = {`,
  ];

  for (const symbol of page.locators) {
    if (symbol.locators.inShadowDom) {
      lines.push(
        `  // Shadow DOM warning: ${symbol.locators.shadowWarning ?? 'Using CSS fallback selector.'}`
      );
    }
    const frames = symbol.locators.frameXPaths
      .map((xp) => quoteTsString(`xpath=${xp}`))
      .join(', ');
    lines.push(`  ${symbol.constName}: {`);
    lines.push(`    selector: ${quoteTsString(resolvePlaywrightSelector(symbol))},`);
    lines.push(`    frameXPaths: [${frames}],`);
    lines.push(`    inShadowDom: ${symbol.locators.inShadowDom ? 'true' : 'false'},`);
    lines.push('  },');
  }

  lines.push('} as const satisfies Record<string, ElementLocator>;');
  lines.push('');

  return {
    path: `src/locators/${page.slug}.locators.ts`,
    content: lines.join('\n'),
    layer: 'locators',
    language: 'typescript',
    description: `Layer 3 XPath/CSS/ARIA locator definitions for ${page.humanName}`,
  };
}

function buildBasePageFile(): GeneratedProjectFile {
  const content = [
    "import { expect, type FrameLocator, type Locator, type Page } from '@playwright/test';",
    '',
    'export abstract class BasePage {',
    '  constructor(protected page: Page) {}',
    '',
    '  setPage(page: Page): void {',
    '    this.page = page;',
    '  }',
    '',
    '  async navigate(url: string): Promise<void> {',
    '    await this.page.goto(url);',
    '  }',
    '',
    '  async goBack(): Promise<void> {',
    '    await this.page.goBack();',
    '  }',
    '',
    '  async goForward(): Promise<void> {',
    '    await this.page.goForward();',
    '  }',
    '',
    '  async reload(): Promise<void> {',
    '    await this.page.reload();',
    '  }',
    '',
    '  async scrollTo(x: number, y: number): Promise<void> {',
    '    await this.page.evaluate(({ scrollX, scrollY }) => window.scrollTo(scrollX, scrollY), {',
    '      scrollX: x,',
    '      scrollY: y,',
    '    });',
    '  }',
    '',
    '  async captureScreenshot(filename: string): Promise<void> {',
    '    await this.page.screenshot({ path: `screenshots/${filename}`, fullPage: true });',
    '  }',
    '',
    '  protected resolve(selector: string, frameXPaths: readonly string[] = []): Locator {',
    '    let scope: Page | FrameLocator = this.page;',
    '    for (const frameXPath of frameXPaths) {',
    '      scope = scope.frameLocator(frameXPath);',
    '    }',
    '    return scope.locator(selector);',
    '  }',
    '',
    '  protected async expectVisible(locator: Locator): Promise<void> {',
    '    await expect(locator).toBeVisible();',
    '  }',
    '',
    '  protected async expectText(locator: Locator, expected: string): Promise<void> {',
    '    await expect(locator).toHaveText(expected);',
    '  }',
    '',
    '  protected async expectValue(locator: Locator, expected: string): Promise<void> {',
    '    await expect(locator).toHaveValue(expected);',
    '  }',
    '}',
    '',
  ].join('\n');

  return {
    path: 'src/pages/BasePage.ts',
    content,
    layer: 'actions',
    language: 'typescript',
    description: 'Layer 2a BasePage with iframe chaining and web-first assertions',
  };
}

function buildPageObjectFile(page: PageModel): GeneratedProjectFile {
  const lines: string[] = [
    "import { getTestPassword } from '../config/env';",
    `import { ${page.pascalName}Locators } from '../locators/${page.slug}.locators';`,
    "import { BasePage } from './BasePage';",
    '',
    `export class ${page.pascalName} extends BasePage {`,
  ];

  const emitted = new Set<string>();

  for (const item of page.steps) {
    if (
      item.step.type === 'navigate' ||
      item.step.type === 'goBack' ||
      item.step.type === 'goForward' ||
      item.step.type === 'reload' ||
      item.step.type === 'scroll' ||
      item.step.type === 'screenshot' ||
      item.step.type === 'openNewTab' ||
      item.step.type === 'switchWindow' ||
      item.step.type === 'closeWindow'
    ) {
      continue;
    }
    if (emitted.has(item.actionCamel)) {
      continue;
    }
    emitted.add(item.actionCamel);

    const symbol = item.locator;
    const locRef = symbol ? `${page.pascalName}Locators.${symbol.constName}` : null;
    const takesValue =
      !item.step.isSensitive &&
      (item.step.type === 'fill' ||
        item.step.type === 'select' ||
        item.step.type === 'assertText' ||
        item.step.type === 'assertValue');

    lines.push(
      `  async ${item.actionCamel}(${takesValue ? 'value: string' : ''}): Promise<void> {`
    );

    if (locRef) {
      lines.push(
        `    const target = this.resolve(${locRef}.selector, ${locRef}.frameXPaths);`
      );
    } else {
      lines.push('    const target = this.page.locator("body");');
    }

    switch (item.step.type) {
      case 'click':
        lines.push('    await target.click();');
        break;
      case 'dblclick':
        lines.push('    await target.dblclick();');
        break;
      case 'fill':
        lines.push(
          `    await target.fill(${item.step.isSensitive ? 'getTestPassword()' : 'value'});`
        );
        break;
      case 'select':
        lines.push('    await target.selectOption(value);');
        break;
      case 'check':
        lines.push('    await target.check();');
        break;
      case 'uncheck':
        lines.push('    await target.uncheck();');
        break;
      case 'press':
        lines.push(`    await target.press(${quoteTsString(item.step.key ?? 'Enter')});`);
        break;
      case 'assertVisible':
        lines.push('    await this.expectVisible(target);');
        break;
      case 'assertText':
        lines.push('    await this.expectText(target, value);');
        break;
      case 'assertValue':
        lines.push(
          `    await this.expectValue(target, ${item.step.isSensitive ? 'getTestPassword()' : 'value'});`
        );
        break;
    }

    lines.push('  }');
    lines.push('');
  }

  lines.push('}');
  lines.push('');

  return {
    path: `src/pages/${page.pascalName}.ts`,
    content: lines.join('\n'),
    layer: 'actions',
    language: 'typescript',
    description: `Layer 2a atomic Page Object actions for ${page.humanName}`,
  };
}

function buildWorkflowFile(
  pages: PageModel[],
  steps: SemanticStep[],
  flowPascal: string
): GeneratedProjectFile {
  const lines: string[] = [
    "import { expect, type BrowserContext, type Page } from '@playwright/test';",
    ...pages.map((p) => `import { ${p.pascalName} } from '../pages/${p.pascalName}';`),
    '',
    `export class ${flowPascal}Workflow {`,
    '  private activePage: Page;',
    '  private readonly context: BrowserContext;',
    ...pages.map((p) => `  private readonly ${p.slug}: ${p.pascalName};`),
    '',
    '  constructor(page: Page) {',
    '    this.activePage = page;',
    '    this.context = page.context();',
    ...pages.map((p) => `    this.${p.slug} = new ${p.pascalName}(page);`),
    '  }',
    '',
    '  private bindActivePage(page: Page): void {',
    '    this.activePage = page;',
    ...pages.map((p) => `    this.${p.slug}.setPage(page);`),
    '  }',
    '',
    '  private async openNewTab(url: string): Promise<void> {',
    '    const newPage = await this.context.newPage();',
    '    await newPage.goto(url);',
    '    this.bindActivePage(newPage);',
    '  }',
    '',
    '  private async switchWindow(index: number): Promise<void> {',
    '    await expect.poll(() => this.context.pages().length).toBeGreaterThan(index);',
    '    const target = this.context.pages()[index] ?? this.activePage;',
    '    await target.bringToFront();',
    "    await target.waitForLoadState('domcontentloaded');",
    '    this.bindActivePage(target);',
    '  }',
    '',
    '  private async closeWindow(): Promise<void> {',
    '    await this.activePage.close();',
    '    const remaining = this.context.pages();',
    '    const fallback = remaining[remaining.length - 1];',
    '    if (fallback) {',
    '      this.bindActivePage(fallback);',
    '    }',
    '  }',
    '',
  ];

  const seenSentences = new Set<string>();

  for (const item of steps) {
    if (seenSentences.has(item.gherkinSentence)) {
      continue;
    }
    seenSentences.add(item.gherkinSentence);

    lines.push(`  /** ${item.gherkinKeyword} ${item.gherkinSentence} */`);
    lines.push(`  async ${item.workflowCamel}(): Promise<void> {`);

    if (item.step.type === 'navigate') {
      lines.push(
        `    await this.${item.pageSlug}.navigate(${quoteTsString(item.step.url ?? 'about:blank')});`
      );
    } else if (item.step.type === 'goBack') {
      lines.push(`    await this.${item.pageSlug}.goBack();`);
    } else if (item.step.type === 'goForward') {
      lines.push(`    await this.${item.pageSlug}.goForward();`);
    } else if (item.step.type === 'reload') {
      lines.push(`    await this.${item.pageSlug}.reload();`);
    } else if (item.step.type === 'scroll') {
      const x = Math.round(item.step.scrollX ?? 0);
      const y = Math.round(item.step.scrollY ?? 0);
      lines.push(`    await this.${item.pageSlug}.scrollTo(${x}, ${y});`);
    } else if (item.step.type === 'screenshot') {
      const filename = item.step.value?.trim() || 'screenshot.png';
      lines.push(`    await this.${item.pageSlug}.captureScreenshot(${quoteTsString(filename)});`);
    } else if (item.step.type === 'openNewTab') {
      lines.push(`    await this.openNewTab(${quoteTsString(item.step.url ?? 'about:blank')});`);
    } else if (item.step.type === 'switchWindow') {
      const idx = Math.max(0, Math.round(item.step.windowIndex ?? 0));
      lines.push(`    await this.switchWindow(${idx});`);
    } else if (item.step.type === 'closeWindow') {
      lines.push('    await this.closeWindow();');
    } else {
      const passesValue =
        !item.step.isSensitive &&
        (item.step.type === 'fill' ||
          item.step.type === 'select' ||
          item.step.type === 'assertText' ||
          item.step.type === 'assertValue');
      const arg = passesValue ? quoteTsString(item.step.value ?? '') : '';
      lines.push(`    await this.${item.pageSlug}.${item.actionCamel}(${arg});`);
    }

    lines.push('  }');
    lines.push('');
  }

  if (seenSentences.size === 0) {
    const firstPage = pages[0]?.slug ?? 'home_page';
    lines.push('  async openDefaultApplication(): Promise<void> {');
    lines.push(`    await this.${firstPage}.navigate("about:blank");`);
    lines.push('  }');
    lines.push('');
  }

  lines.push('}');
  lines.push('');

  return {
    path: `src/workflows/${flowPascal}Workflow.ts`,
    content: lines.join('\n'),
    layer: 'workflow',
    language: 'typescript',
    description: 'Layer 2b business workflow orchestrating Page Objects',
  };
}

function buildStepsFile(
  flowSlug: string,
  flowPascal: string,
  steps: SemanticStep[]
): GeneratedProjectFile {
  const lines: string[] = [
    "import { createBdd } from 'playwright-bdd';",
    `import { ${flowPascal}Workflow } from '../workflows/${flowPascal}Workflow';`,
    '',
    'const { Given, When, Then } = createBdd();',
    '',
  ];

  const seenSentences = new Set<string>();
  let activeFn: 'Given' | 'When' | 'Then' = 'Given';

  if (steps.length === 0) {
    lines.push('Given("the user opens the target application", async ({ page }) => {');
    lines.push(`  const workflow = new ${flowPascal}Workflow(page);`);
    lines.push('  await workflow.openDefaultApplication();');
    lines.push('});');
    lines.push('');
  } else {
    for (const item of steps) {
      if (item.gherkinKeyword === 'Given') activeFn = 'Given';
      else if (item.gherkinKeyword === 'When') activeFn = 'When';
      else if (item.gherkinKeyword === 'Then') activeFn = 'Then';

      if (seenSentences.has(item.gherkinSentence)) {
        continue;
      }
      seenSentences.add(item.gherkinSentence);

      lines.push(`${activeFn}(${quoteTsString(item.gherkinSentence)}, async ({ page }) => {`);
      lines.push(`  const workflow = new ${flowPascal}Workflow(page);`);
      lines.push(`  await workflow.${item.workflowCamel}();`);
      lines.push('});');
      lines.push('');
    }
  }

  return {
    path: `src/steps/${flowSlug}.steps.ts`,
    content: lines.join('\n'),
    layer: 'workflow',
    language: 'typescript',
    description: 'playwright-bdd Gherkin step definitions delegating to Layer 2b workflows',
  };
}

function buildFeatureFile(
  testName: string,
  flowSlug: string,
  steps: SemanticStep[]
): GeneratedProjectFile {
  const lines: string[] = [
    `Feature: ${testName}`,
    '  Automated end-to-end acceptance flow recorded with EzzTesting Recorder.',
    '',
    `  Scenario: ${testName}`,
  ];

  if (steps.length === 0) {
    lines.push('    Given the user opens the target application');
  } else {
    for (const item of steps) {
      lines.push(`    ${item.gherkinKeyword} ${item.gherkinSentence}`);
    }
  }

  lines.push('');
  return {
    path: `features/${flowSlug}.feature`,
    content: lines.join('\n'),
    layer: 'gherkin',
    language: 'gherkin',
    description: 'Layer 1 pure Gherkin BDD Feature & Scenario specification',
  };
}

export function generatePlaywrightTsProject(
  steps: readonly RecordedStep[],
  options: GeneratorOptions
): GeneratedProjectBundle {
  const model = buildSemanticProjectModel(steps, options.testName);
  const rootDir = `${model.flowSlug}-playwright-ts`;

  const envTs = [
    `export const BASE_URL = process.env.BASE_URL ?? ${quoteTsString(model.baseUrl)};`,
    '',
    'export function getTestPassword(): string {',
    "  return process.env.TEST_PASSWORD ?? '';",
    '}',
    '',
  ].join('\n');

  const playwrightConfig = [
    "import { defineConfig } from '@playwright/test';",
    "import { defineBddConfig } from 'playwright-bdd';",
    '',
    'const testDir = defineBddConfig({',
    "  features: 'features/*.feature',",
    "  steps: 'src/steps/*.steps.ts',",
    '});',
    '',
    'export default defineConfig({',
    '  testDir,',
    '  use: {',
    '    headless: true,',
    "    trace: 'on-first-retry',",
    '  },',
    '});',
    '',
  ].join('\n');

  const packageJson = JSON.stringify(
    {
      name: rootDir,
      version: '1.0.0',
      private: true,
      scripts: {
        test: 'bddgen && playwright test',
        'test:headed': 'bddgen && playwright test --headed',
      },
      devDependencies: {
        '@playwright/test': '^1.50.0',
        'playwright-bdd': '^8.2.0',
        typescript: '^5.8.0',
      },
    },
    null,
    2
  );

  const tsconfigJson = JSON.stringify(
    {
      compilerOptions: {
        target: 'ES2022',
        module: 'ESNext',
        moduleResolution: 'Bundler',
        strict: true,
        noEmit: true,
        esModuleInterop: true,
        skipLibCheck: true,
      },
      include: ['src/**/*', 'playwright.config.ts'],
    },
    null,
    2
  );

  const envExample = [
    `BASE_URL=${model.baseUrl}`,
    'TEST_PASSWORD=replace_with_test_password',
    '',
  ].join('\n');

  const readmeContent = [
    `# ${model.testName} (Playwright TypeScript — playwright-bdd 3-Layer Architecture)`,
    '',
    '- **Layer 1 (Gherkin):** `features/*.feature`',
    '- **Layer 2b (Workflows & BDD Steps):** `src/workflows/` & `src/steps/`',
    '- **Layer 2a (Page Objects):** `src/pages/`',
    '- **Layer 3 (Locators & Config):** `src/locators/` & `src/config/env.ts`',
    '',
    '## Quick Start',
    '',
    '```bash',
    'npm install',
    'npx playwright install chromium',
    `${model.hasSensitive ? 'TEST_PASSWORD="your-password" ' : ''}npm run test:headed`,
    '```',
    '',
  ].join('\n');

  const files: GeneratedProjectFile[] = [
    buildFeatureFile(model.testName, model.flowSlug, model.steps),
    buildStepsFile(model.flowSlug, model.flowPascal, model.steps),
    buildWorkflowFile(model.pages, model.steps, model.flowPascal),
    ...model.pages.map((p) => buildPageObjectFile(p)),
    buildBasePageFile(),
    ...model.pages.map((p) => buildLocatorsFile(p)),
    {
      path: 'src/config/env.ts',
      content: envTs,
      layer: 'config',
      language: 'typescript',
      description: 'Base URL and TEST_PASSWORD environment helper',
    },
    {
      path: 'playwright.config.ts',
      content: playwrightConfig,
      layer: 'config',
      language: 'typescript',
      description: 'Playwright + playwright-bdd runner configuration',
    },
    {
      path: 'package.json',
      content: `${packageJson}\n`,
      layer: 'config',
      language: 'json',
      description: 'NPM scripts and Playwright BDD dependencies',
    },
    {
      path: 'tsconfig.json',
      content: `${tsconfigJson}\n`,
      layer: 'config',
      language: 'json',
      description: 'Strict TypeScript compiler configuration',
    },
    {
      path: '.env.example',
      content: envExample,
      layer: 'config',
      language: 'text',
      description: 'Environment variable template for secrets',
    },
    {
      path: 'README.md',
      content: readmeContent,
      layer: 'docs',
      language: 'markdown',
      description: 'Project structure overview and run instructions',
    },
  ];

  return {
    rootDir,
    framework: 'playwright-ts',
    files,
  };
}
