import type { GeneratorOptions, RecordedStep } from '../../types/ir';
import { quotePythonString } from '../../../utils/stringEscape';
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
    `"""Layer 3 — Locator repository for ${page.humanName}."""`,
    'from dataclasses import dataclass',
    '',
    '',
    '@dataclass(frozen=True)',
    'class ElementLocator:',
    '    selector: str',
    '    frame_xpaths: tuple[str, ...] = ()',
    '    in_shadow_dom: bool = False',
    '',
    '',
    `class ${page.pascalName}Locators:`,
  ];

  if (page.locators.length === 0) {
    lines.push('    pass');
  } else {
    for (const symbol of page.locators) {
      if (symbol.locators.inShadowDom) {
        lines.push(
          `    # Shadow DOM warning: ${symbol.locators.shadowWarning ?? 'Using CSS fallback selector.'}`
        );
      }
      const selector = quotePythonString(resolvePlaywrightSelector(symbol));
      const framesTuple =
        symbol.locators.frameXPaths.length > 0
          ? `(${symbol.locators.frameXPaths.map((xp) => quotePythonString(`xpath=${xp}`)).join(', ')},)`
          : '()';
      lines.push(
        `    ${symbol.constName} = ElementLocator(selector=${selector}, frame_xpaths=${framesTuple}, in_shadow_dom=${symbol.locators.inShadowDom ? 'True' : 'False'})`
      );
    }
  }

  lines.push('');
  return {
    path: `locators/${page.slug}_locators.py`,
    content: lines.join('\n'),
    layer: 'locators',
    language: 'python',
    description: `Layer 3 XPath/CSS/ARIA locator constants for ${page.humanName}`,
  };
}

function buildBasePageFile(): GeneratedProjectFile {
  const content = [
    '"""Layer 2a — Base Page Object with iframe chaining & Shadow DOM support."""',
    'from playwright.sync_api import Locator, Page, expect',
    '',
    '',
    'class BasePage:',
    '    def __init__(self, page: Page) -> None:',
    '        self.page = page',
    '',
    '    def navigate(self, url: str) -> None:',
    '        self.page.goto(url)',
    '',
    '    def go_back(self) -> None:',
    '        self.page.go_back()',
    '',
    '    def go_forward(self) -> None:',
    '        self.page.go_forward()',
    '',
    '    def reload(self) -> None:',
    '        self.page.reload()',
    '',
    '    def scroll_to(self, x: int, y: int) -> None:',
    '        self.page.evaluate("([x, y]) => window.scrollTo(x, y)", [x, y])',
    '',
    '    def capture_screenshot(self, filename: str) -> None:',
    '        self.page.screenshot(path=f"screenshots/{filename}", full_page=True)',
    '',
    '    def resolve(self, selector: str, frame_xpaths: tuple[str, ...] = ()) -> Locator:',
    '        scope = self.page',
    '        for frame_xpath in frame_xpaths:',
    '            scope = scope.frame_locator(frame_xpath)',
    '        return scope.locator(selector)',
    '',
    '    def expect_visible(self, locator: Locator) -> None:',
    '        expect(locator).to_be_visible()',
    '',
    '    def expect_text(self, locator: Locator, expected: str) -> None:',
    '        expect(locator).to_have_text(expected)',
    '',
    '    def expect_value(self, locator: Locator, expected: str) -> None:',
    '        expect(locator).to_have_value(expected)',
    '',
  ].join('\n');

  return {
    path: 'pages/base_page.py',
    content,
    layer: 'actions',
    language: 'python',
    description: 'Layer 2a BasePage resolving locators and nested iframes',
  };
}

function buildPageObjectFile(page: PageModel): GeneratedProjectFile {
  const lines: string[] = [
    `"""Layer 2a — Atomic Page Object actions for ${page.humanName}."""`,
    'from config.settings import get_test_password',
    `from locators.${page.slug}_locators import ${page.pascalName}Locators`,
    'from pages.base_page import BasePage',
    '',
    '',
    `class ${page.pascalName}(BasePage):`,
  ];

  const emittedMethods = new Set<string>();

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
    if (emittedMethods.has(item.actionSnake)) {
      continue;
    }
    emittedMethods.add(item.actionSnake);

    const symbol = item.locator;
    const locRef = symbol
      ? `${page.pascalName}Locators.${symbol.constName}`
      : null;

    const takesValue =
      !item.step.isSensitive &&
      (item.step.type === 'fill' ||
        item.step.type === 'select' ||
        item.step.type === 'assertText' ||
        item.step.type === 'assertValue');

    const sig = takesValue
      ? `    def ${item.actionSnake}(self, value: str) -> None:`
      : `    def ${item.actionSnake}(self) -> None:`;

    lines.push(sig);

    if (locRef) {
      lines.push(
        `        target = self.resolve(${locRef}.selector, ${locRef}.frame_xpaths)`
      );
    } else {
      lines.push('        target = self.page.locator("body")');
    }

    switch (item.step.type) {
      case 'click':
        lines.push('        target.click()');
        break;
      case 'dblclick':
        lines.push('        target.dblclick()');
        break;
      case 'fill':
        lines.push(
          `        target.fill(${item.step.isSensitive ? 'get_test_password()' : 'value'})`
        );
        break;
      case 'select':
        lines.push('        target.select_option(value)');
        break;
      case 'check':
        lines.push('        target.check()');
        break;
      case 'uncheck':
        lines.push('        target.uncheck()');
        break;
      case 'press':
        lines.push(`        target.press(${quotePythonString(item.step.key ?? 'Enter')})`);
        break;
      case 'assertVisible':
        lines.push('        self.expect_visible(target)');
        break;
      case 'assertText':
        lines.push('        self.expect_text(target, value)');
        break;
      case 'assertValue':
        lines.push(
          `        self.expect_value(target, ${item.step.isSensitive ? 'get_test_password()' : 'value'})`
        );
        break;
    }

    lines.push('');
  }

  if (emittedMethods.size === 0) {
    lines.push('    pass');
    lines.push('');
  }

  return {
    path: `pages/${page.slug}.py`,
    content: lines.join('\n'),
    layer: 'actions',
    language: 'python',
    description: `Layer 2a Page Object actions for ${page.humanName}`,
  };
}

function buildWorkflowFile(
  pages: PageModel[],
  steps: SemanticStep[],
  flowSlug: string,
  flowPascal: string
): GeneratedProjectFile {
  const lines: string[] = [
    `"""Layer 2b — Business workflows orchestrating Page Objects for ${flowPascal}."""`,
    'from playwright.sync_api import Page',
    ...pages.map((p) => `from pages.${p.slug} import ${p.pascalName}`),
    '',
    '',
    `class ${flowPascal}Workflow:`,
    '    def __init__(self, page: Page) -> None:',
    '        self.page = page',
    '        self.context = page.context',
    ...pages.map((p) => `        self.${p.slug} = ${p.pascalName}(page)`),
    '',
    '    def _bind_active_page(self, active_page: Page) -> None:',
    '        self.page = active_page',
    ...pages.map((p) => `        self.${p.slug}.page = active_page`),
    '',
    '    def _open_new_tab(self, url: str) -> None:',
    '        new_page = self.context.new_page()',
    '        new_page.goto(url)',
    '        self._bind_active_page(new_page)',
    '',
    '    def _switch_window(self, index: int) -> None:',
    '        while len(self.context.pages) <= index:',
    '            self.context.wait_for_event("page")',
    '        target = self.context.pages[index]',
    '        target.bring_to_front()',
    '        target.wait_for_load_state("domcontentloaded")',
    '        self._bind_active_page(target)',
    '',
    '    def _close_window(self) -> None:',
    '        self.page.close()',
    '        if self.context.pages:',
    '            self._bind_active_page(self.context.pages[-1])',
    '',
  ];

  const seenSentences = new Set<string>();

  for (const item of steps) {
    if (seenSentences.has(item.gherkinSentence)) {
      continue;
    }
    seenSentences.add(item.gherkinSentence);

    lines.push(`    def ${item.workflowSnake}(self) -> None:`);
    lines.push(`        """${item.gherkinKeyword} ${item.gherkinSentence}"""`);

    if (item.step.type === 'navigate') {
      lines.push(`        self.${item.pageSlug}.navigate(${quotePythonString(item.step.url ?? 'about:blank')})`);
    } else if (item.step.type === 'goBack') {
      lines.push(`        self.${item.pageSlug}.go_back()`);
    } else if (item.step.type === 'goForward') {
      lines.push(`        self.${item.pageSlug}.go_forward()`);
    } else if (item.step.type === 'reload') {
      lines.push(`        self.${item.pageSlug}.reload()`);
    } else if (item.step.type === 'scroll') {
      const x = Math.round(item.step.scrollX ?? 0);
      const y = Math.round(item.step.scrollY ?? 0);
      lines.push(`        self.${item.pageSlug}.scroll_to(${x}, ${y})`);
    } else if (item.step.type === 'screenshot') {
      const filename = item.step.value?.trim() || 'screenshot.png';
      lines.push(`        self.${item.pageSlug}.capture_screenshot(${quotePythonString(filename)})`);
    } else if (item.step.type === 'openNewTab') {
      lines.push(
        `        self._open_new_tab(${quotePythonString(item.step.url ?? 'about:blank')})`
      );
    } else if (item.step.type === 'switchWindow') {
      const idx = Math.max(0, Math.round(item.step.windowIndex ?? 0));
      lines.push(`        self._switch_window(${idx})`);
    } else if (item.step.type === 'closeWindow') {
      lines.push('        self._close_window()');
    } else {
      const passesValue =
        !item.step.isSensitive &&
        (item.step.type === 'fill' ||
          item.step.type === 'select' ||
          item.step.type === 'assertText' ||
          item.step.type === 'assertValue');
      const arg = passesValue ? quotePythonString(item.step.value ?? '') : '';
      lines.push(`        self.${item.pageSlug}.${item.actionSnake}(${arg})`);
    }
    lines.push('');
  }

  if (seenSentences.size === 0) {
    const firstPage = pages[0]?.slug ?? 'home_page';
    lines.push('    def open_default_application(self) -> None:');
    lines.push(`        self.${firstPage}.navigate("about:blank")`);
    lines.push('');
  }

  return {
    path: `workflows/${flowSlug}_workflow.py`,
    content: lines.join('\n'),
    layer: 'workflow',
    language: 'python',
    description: 'Layer 2b business workflow class composing Page Objects',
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

function buildBddStepsFile(
  flowSlug: string,
  flowPascal: string,
  steps: SemanticStep[]
): GeneratedProjectFile {
  const lines: string[] = [
    `"""pytest-bdd step bindings delegating Layer 1 Gherkin steps to Layer 2b workflows."""`,
    'from pytest_bdd import given, scenarios, then, when',
    `from workflows.${flowSlug}_workflow import ${flowPascal}Workflow`,
    '',
    `scenarios(${quotePythonString(`../features/${flowSlug}.feature`)})`,
    '',
  ];

  const seenSentences = new Set<string>();
  let activeDecorator: 'given' | 'when' | 'then' = 'given';

  if (steps.length === 0) {
    lines.push('');
    lines.push('@given("the user opens the target application")');
    lines.push(`def step_open_default(workflow: ${flowPascal}Workflow) -> None:`);
    lines.push('    workflow.open_default_application()');
    lines.push('');
  } else {
    for (const item of steps) {
      if (item.gherkinKeyword === 'Given') activeDecorator = 'given';
      else if (item.gherkinKeyword === 'When') activeDecorator = 'when';
      else if (item.gherkinKeyword === 'Then') activeDecorator = 'then';

      if (seenSentences.has(item.gherkinSentence)) {
        continue;
      }
      seenSentences.add(item.gherkinSentence);

      lines.push('');
      lines.push(`@${activeDecorator}(${quotePythonString(item.gherkinSentence)})`);
      lines.push(`def ${item.workflowSnake}(workflow: ${flowPascal}Workflow) -> None:`);
      lines.push(`    workflow.${item.workflowSnake}()`);
    }
    lines.push('');
  }

  return {
    path: `tests/test_${flowSlug}_steps.py`,
    content: lines.join('\n'),
    layer: 'workflow',
    language: 'python',
    description: 'pytest-bdd Gherkin step bindings calling Layer 2b workflow methods',
  };
}

export function generatePlaywrightPyProject(
  steps: readonly RecordedStep[],
  options: GeneratorOptions
): GeneratedProjectBundle {
  const model = buildSemanticProjectModel(steps, options.testName);
  const rootDir = `${model.flowSlug}-playwright-py`;

  const settingsContent = [
    '"""Centralized environment & secret configuration."""',
    'import os',
    '',
    `BASE_URL = os.environ.get("BASE_URL", ${quotePythonString(model.baseUrl)})`,
    '',
    '',
    'def get_test_password() -> str:',
    '    return os.environ["TEST_PASSWORD"]',
    '',
  ].join('\n');

  const conftestContent = [
    '"""Pytest fixtures providing the Layer 2b Workflow instance to BDD steps."""',
    'import pytest',
    'from playwright.sync_api import Page',
    `from workflows.${model.flowSlug}_workflow import ${model.flowPascal}Workflow`,
    '',
    '',
    '@pytest.fixture',
    `def workflow(page: Page) -> ${model.flowPascal}Workflow:`,
    `    return ${model.flowPascal}Workflow(page)`,
    '',
  ].join('\n');

  const pytestIni = [
    '[pytest]',
    'pythonpath = .',
    'testpaths = tests',
    'addopts = -v',
    '',
  ].join('\n');

  const requirementsTxt = [
    'pytest>=8.0',
    'pytest-playwright>=0.5',
    'pytest-bdd>=7.2',
    'python-dotenv>=1.0',
    '',
  ].join('\n');

  const envExample = [
    `BASE_URL=${model.baseUrl}`,
    'TEST_PASSWORD=replace_with_test_password',
    '',
  ].join('\n');

  const readmeContent = [
    `# ${model.testName} (Playwright Python — pytest-bdd 3-Layer Architecture)`,
    '',
    'Production-structured 3-layer test project generated by **EzzTesting Recorder**:',
    '',
    '- **Layer 1 (Gherkin):** `features/` holds business-readable `.feature` scenarios.',
    '- **Layer 2b (Workflows & BDD Steps):** `workflows/` and `tests/test_*_steps.py` orchestrate domain flows.',
    '- **Layer 2a (Page Objects):** `pages/` contains atomic UI actions with auto-waiting & iframe support.',
    '- **Layer 3 (Locators & Config):** `locators/` isolates all XPath/CSS/ARIA selectors; `config/settings.py` reads environment secrets.',
    '',
    '## Quick Start',
    '',
    '```bash',
    'python3 -m venv .venv && source .venv/bin/activate',
    'pip install -r requirements.txt',
    'playwright install chromium',
    `${model.hasSensitive ? 'TEST_PASSWORD="your-password" ' : ''}pytest --headed`,
    '```',
    '',
  ].join('\n');

  const files: GeneratedProjectFile[] = [
    buildFeatureFile(model.testName, model.flowSlug, model.steps),
    buildBddStepsFile(model.flowSlug, model.flowPascal, model.steps),
    buildWorkflowFile(model.pages, model.steps, model.flowSlug, model.flowPascal),
    ...model.pages.map((p) => buildPageObjectFile(p)),
    buildBasePageFile(),
    ...model.pages.map((p) => buildLocatorsFile(p)),
    {
      path: 'tests/conftest.py',
      content: conftestContent,
      layer: 'config',
      language: 'python',
      description: 'Pytest fixture wiring Playwright Page into the Workflow layer',
    },
    {
      path: 'config/settings.py',
      content: settingsContent,
      layer: 'config',
      language: 'python',
      description: 'Base URL and TEST_PASSWORD environment accessor',
    },
    {
      path: 'locators/__init__.py',
      content: '',
      layer: 'locators',
      language: 'python',
      description: 'Python package marker for locators',
    },
    {
      path: 'pages/__init__.py',
      content: '',
      layer: 'actions',
      language: 'python',
      description: 'Python package marker for pages',
    },
    {
      path: 'workflows/__init__.py',
      content: '',
      layer: 'workflow',
      language: 'python',
      description: 'Python package marker for workflows',
    },
    {
      path: 'pytest.ini',
      content: pytestIni,
      layer: 'config',
      language: 'text',
      description: 'Pytest discovery & pythonpath configuration',
    },
    {
      path: 'requirements.txt',
      content: requirementsTxt,
      layer: 'config',
      language: 'text',
      description: 'Python Playwright & pytest-bdd dependencies',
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
      description: 'Project structure and execution guide',
    },
  ];

  return {
    rootDir,
    framework: 'playwright-py',
    files,
  };
}
