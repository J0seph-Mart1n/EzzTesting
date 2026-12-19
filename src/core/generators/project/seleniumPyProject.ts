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

const SELENIUM_PY_KEYS: Record<string, string> = {
  Enter: 'Keys.ENTER',
  Escape: 'Keys.ESCAPE',
  Tab: 'Keys.TAB',
  Backspace: 'Keys.BACKSPACE',
  ArrowDown: 'Keys.ARROW_DOWN',
  ArrowUp: 'Keys.ARROW_UP',
  ArrowLeft: 'Keys.ARROW_LEFT',
  ArrowRight: 'Keys.ARROW_RIGHT',
};

function buildLocatorsFile(page: PageModel): GeneratedProjectFile {
  const lines: string[] = [
    `"""Layer 3 — Selenium locator repository for ${page.humanName}."""`,
    'from dataclasses import dataclass',
    'from selenium.webdriver.common.by import By',
    '',
    '',
    '@dataclass(frozen=True)',
    'class ElementLocator:',
    '    by: str',
    '    value: str',
    '    frame_xpaths: tuple[str, ...] = ()',
    '    in_shadow_dom: bool = False',
    '    shadow_hops: tuple[str, ...] = ()',
    '',
    '',
    `class ${page.pascalName}Locators:`,
  ];

  if (page.locators.length === 0) {
    lines.push('    pass');
  } else {
    for (const symbol of page.locators) {
      const loc = symbol.locators;
      if (loc.inShadowDom) {
        lines.push(
          `    # Shadow DOM warning: ${loc.shadowWarning ?? 'Traversing Shadow Root via CSS selectors.'}`
        );
      }

      const useCss = loc.inShadowDom || symbol.preferredStrategy === 'css';
      const byExpr = useCss ? 'By.CSS_SELECTOR' : 'By.XPATH';
      const valExpr = quotePythonString(useCss ? loc.css : loc.xpath);
      const framesExpr =
        loc.frameXPaths.length > 0
          ? `(${loc.frameXPaths.map((xp) => quotePythonString(xp)).join(', ')},)`
          : '()';
      const hops = loc.inShadowDom
        ? loc.css
            .split(' >> ')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
      const hopsExpr =
        hops.length > 0
          ? `(${hops.map((h) => quotePythonString(h)).join(', ')},)`
          : '()';

      lines.push(
        `    ${symbol.constName} = ElementLocator(by=${byExpr}, value=${valExpr}, frame_xpaths=${framesExpr}, in_shadow_dom=${loc.inShadowDom ? 'True' : 'False'}, shadow_hops=${hopsExpr})`
      );
    }
  }

  lines.push('');
  return {
    path: `locators/${page.slug}_locators.py`,
    content: lines.join('\n'),
    layer: 'locators',
    language: 'python',
    description: `Layer 3 By.XPATH / By.CSS_SELECTOR locators for ${page.humanName}`,
  };
}

function buildBasePageFile(): GeneratedProjectFile {
  const content = [
    '"""Layer 2a — Base Selenium Page Object with WebDriverWait, iframes, and shadow_root traversal."""',
    'import os',
    'from collections.abc import Callable',
    'from typing import TypeVar',
    'from selenium.webdriver.common.action_chains import ActionChains',
    'from selenium.webdriver.common.by import By',
    'from selenium.webdriver.remote.webdriver import WebDriver',
    'from selenium.webdriver.remote.webelement import WebElement',
    'from selenium.webdriver.support import expected_conditions as EC',
    'from selenium.webdriver.support.ui import Select, WebDriverWait',
    'from config.settings import EXPLICIT_WAIT_SECONDS',
    '',
    'T = TypeVar("T")',
    '',
    '',
    'class BasePage:',
    '    def __init__(self, driver: WebDriver) -> None:',
    '        self.driver = driver',
    '        self.wait = WebDriverWait(driver, EXPLICIT_WAIT_SECONDS)',
    '',
    '    def navigate(self, url: str) -> None:',
    '        self.driver.get(url)',
    '',
    '    def go_back(self) -> None:',
    '        self.driver.back()',
    '',
    '    def go_forward(self) -> None:',
    '        self.driver.forward()',
    '',
    '    def reload(self) -> None:',
    '        self.driver.refresh()',
    '',
    '    def scroll_to(self, x: int, y: int) -> None:',
    '        self.driver.execute_script("window.scrollTo(arguments[0], arguments[1]);", x, y)',
    '',
    '    def capture_screenshot(self, filename: str) -> None:',
    '        os.makedirs("screenshots", exist_ok=True)',
    '        self.driver.save_screenshot(f"screenshots/{filename}")',
    '',
    '    def open_new_tab(self, url: str) -> None:',
    '        self.driver.switch_to.new_window("tab")',
    '        self.driver.get(url)',
    '',
    '    def switch_window(self, index: int) -> None:',
    '        self.wait.until(lambda d: len(d.window_handles) > index)',
    '        self.driver.switch_to.window(self.driver.window_handles[index])',
    '',
    '    def close_window(self) -> None:',
    '        self.driver.close()',
    '        if self.driver.window_handles:',
    '            self.driver.switch_to.window(self.driver.window_handles[-1])',
    '',
    '    def _with_frames(self, frame_xpaths: tuple[str, ...], action: Callable[[], T]) -> T:',
    '        if not frame_xpaths:',
    '            return action()',
    '        try:',
    '            for frame_xpath in frame_xpaths:',
    '                self.wait.until(',
    '                    EC.frame_to_be_available_and_switch_to_it((By.XPATH, frame_xpath))',
    '                )',
    '            return action()',
    '        finally:',
    '            self.driver.switch_to.default_content()',
    '',
    '    def _find_element(',
    '        self,',
    '        by: str,',
    '        value: str,',
    '        clickable: bool,',
    '        in_shadow_dom: bool,',
    '        shadow_hops: tuple[str, ...],',
    '    ) -> WebElement:',
    '        if in_shadow_dom and len(shadow_hops) >= 2:',
    '            current = self.wait.until(',
    '                EC.presence_of_element_located((By.CSS_SELECTOR, shadow_hops[0]))',
    '            )',
    '            for hop in shadow_hops[1:]:',
    '                current = current.shadow_root.find_element(By.CSS_SELECTOR, hop)',
    '            return current',
    '        condition = (',
    '            EC.element_to_be_clickable((by, value))',
    '            if clickable',
    '            else EC.visibility_of_element_located((by, value))',
    '        )',
    '        return self.wait.until(condition)',
    '',
    '    def click(self, loc: object) -> None:',
    '        def _run() -> None:',
    '            el = self._find_element(loc.by, loc.value, True, loc.in_shadow_dom, loc.shadow_hops)',
    '            el.click()',
    '        self._with_frames(loc.frame_xpaths, _run)',
    '',
    '    def double_click(self, loc: object) -> None:',
    '        def _run() -> None:',
    '            el = self._find_element(loc.by, loc.value, True, loc.in_shadow_dom, loc.shadow_hops)',
    '            ActionChains(self.driver).double_click(el).perform()',
    '        self._with_frames(loc.frame_xpaths, _run)',
    '',
    '    def fill(self, loc: object, text: str) -> None:',
    '        def _run() -> None:',
    '            el = self._find_element(loc.by, loc.value, False, loc.in_shadow_dom, loc.shadow_hops)',
    '            el.clear()',
    '            el.send_keys(text)',
    '        self._with_frames(loc.frame_xpaths, _run)',
    '',
    '    def select_value(self, loc: object, value: str) -> None:',
    '        def _run() -> None:',
    '            el = self._find_element(loc.by, loc.value, False, loc.in_shadow_dom, loc.shadow_hops)',
    '            Select(el).select_by_value(value)',
    '        self._with_frames(loc.frame_xpaths, _run)',
    '',
    '    def set_checked(self, loc: object, should_check: bool) -> None:',
    '        def _run() -> None:',
    '            el = self._find_element(loc.by, loc.value, True, loc.in_shadow_dom, loc.shadow_hops)',
    '            if el.is_selected() != should_check:',
    '                el.click()',
    '        self._with_frames(loc.frame_xpaths, _run)',
    '',
    '    def press_key(self, loc: object, key: str) -> None:',
    '        def _run() -> None:',
    '            el = self._find_element(loc.by, loc.value, False, loc.in_shadow_dom, loc.shadow_hops)',
    '            el.send_keys(key)',
    '        self._with_frames(loc.frame_xpaths, _run)',
    '',
    '    def assert_visible(self, loc: object) -> None:',
    '        def _run() -> None:',
    '            el = self._find_element(loc.by, loc.value, False, loc.in_shadow_dom, loc.shadow_hops)',
    '            assert el.is_displayed()',
    '        self._with_frames(loc.frame_xpaths, _run)',
    '',
    '    def assert_text(self, loc: object, expected: str) -> None:',
    '        def _run() -> None:',
    '            el = self._find_element(loc.by, loc.value, False, loc.in_shadow_dom, loc.shadow_hops)',
    '            assert el.text.strip() == expected',
    '        self._with_frames(loc.frame_xpaths, _run)',
    '',
    '    def assert_value(self, loc: object, expected: str) -> None:',
    '        def _run() -> None:',
    '            el = self._find_element(loc.by, loc.value, False, loc.in_shadow_dom, loc.shadow_hops)',
    '            assert el.get_attribute("value") == expected',
    '        self._with_frames(loc.frame_xpaths, _run)',
    '',
  ].join('\n');

  return {
    path: 'pages/base_page.py',
    content,
    layer: 'actions',
    language: 'python',
    description: 'Layer 2a Selenium BasePage with explicit WebDriverWait, iframes & shadow_root',
  };
}

function buildPageObjectFile(page: PageModel): GeneratedProjectFile {
  const hasPress = page.steps.some((s) => s.step.type === 'press');
  const lines: string[] = [
    `"""Layer 2a — Atomic Selenium Page Object actions for ${page.humanName}."""`,
    ...(hasPress ? ['from selenium.webdriver.common.keys import Keys'] : []),
    'from config.settings import get_test_password',
    `from locators.${page.slug}_locators import ${page.pascalName}Locators`,
    'from pages.base_page import BasePage',
    '',
    '',
    `class ${page.pascalName}(BasePage):`,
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
    if (emitted.has(item.actionSnake)) {
      continue;
    }
    emitted.add(item.actionSnake);

    const symbol: LocatorSymbol | undefined = item.locator;
    const locRef = symbol ? `${page.pascalName}Locators.${symbol.constName}` : 'None';
    const takesValue =
      !item.step.isSensitive &&
      (item.step.type === 'fill' ||
        item.step.type === 'select' ||
        item.step.type === 'assertText' ||
        item.step.type === 'assertValue');

    lines.push(
      `    def ${item.actionSnake}(self${takesValue ? ', value: str' : ''}) -> None:`
    );

    switch (item.step.type) {
      case 'click':
        lines.push(`        self.click(${locRef})`);
        break;
      case 'dblclick':
        lines.push(`        self.double_click(${locRef})`);
        break;
      case 'fill':
        lines.push(
          `        self.fill(${locRef}, ${item.step.isSensitive ? 'get_test_password()' : 'value'})`
        );
        break;
      case 'select':
        lines.push(`        self.select_value(${locRef}, value)`);
        break;
      case 'check':
        lines.push(`        self.set_checked(${locRef}, True)`);
        break;
      case 'uncheck':
        lines.push(`        self.set_checked(${locRef}, False)`);
        break;
      case 'press': {
        const keyExpr =
          SELENIUM_PY_KEYS[item.step.key ?? 'Enter'] ??
          quotePythonString(item.step.key ?? 'Enter');
        lines.push(`        self.press_key(${locRef}, ${keyExpr})`);
        break;
      }
      case 'assertVisible':
        lines.push(`        self.assert_visible(${locRef})`);
        break;
      case 'assertText':
        lines.push(`        self.assert_text(${locRef}, value)`);
        break;
      case 'assertValue':
        lines.push(
          `        self.assert_value(${locRef}, ${item.step.isSensitive ? 'get_test_password()' : 'value'})`
        );
        break;
    }

    lines.push('');
  }

  if (emitted.size === 0) {
    lines.push('    pass');
    lines.push('');
  }

  return {
    path: `pages/${page.slug}.py`,
    content: lines.join('\n'),
    layer: 'actions',
    language: 'python',
    description: `Layer 2a Selenium Page Object for ${page.humanName}`,
  };
}

function buildWorkflowFile(
  pages: PageModel[],
  steps: SemanticStep[],
  flowSlug: string,
  flowPascal: string
): GeneratedProjectFile {
  const lines: string[] = [
    `"""Layer 2b — Business workflows orchestrating Selenium Page Objects."""`,
    'from selenium.webdriver.remote.webdriver import WebDriver',
    ...pages.map((p) => `from pages.${p.slug} import ${p.pascalName}`),
    '',
    '',
    `class ${flowPascal}Workflow:`,
    '    def __init__(self, driver: WebDriver) -> None:',
    '        self.driver = driver',
    ...pages.map((p) => `        self.${p.slug} = ${p.pascalName}(driver)`),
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
      lines.push(
        `        self.${item.pageSlug}.navigate(${quotePythonString(item.step.url ?? 'about:blank')})`
      );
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
        `        self.${item.pageSlug}.open_new_tab(${quotePythonString(item.step.url ?? 'about:blank')})`
      );
    } else if (item.step.type === 'switchWindow') {
      const idx = Math.max(0, Math.round(item.step.windowIndex ?? 0));
      lines.push(`        self.${item.pageSlug}.switch_window(${idx})`);
    } else if (item.step.type === 'closeWindow') {
      lines.push(`        self.${item.pageSlug}.close_window()`);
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
    description: 'Layer 2b business workflow class orchestrating Selenium Page Objects',
  };
}

function buildFeatureFile(
  testName: string,
  flowSlug: string,
  steps: SemanticStep[]
): GeneratedProjectFile {
  const lines: string[] = [
    `Feature: ${testName}`,
    '  Automated Selenium BDD acceptance flow generated by EzzTesting Recorder.',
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
    '"""pytest-bdd step bindings delegating Layer 1 Gherkin steps to Layer 2b workflows."""',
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
    description: 'pytest-bdd step definitions delegating to Layer 2b workflows',
  };
}

export function generateSeleniumPyProject(
  steps: readonly RecordedStep[],
  options: GeneratorOptions
): GeneratedProjectBundle {
  const model = buildSemanticProjectModel(steps, options.testName);
  const rootDir = `${model.flowSlug}-selenium-py`;

  const settingsContent = [
    '"""Centralized Selenium settings & secret accessors."""',
    'import os',
    '',
    `BASE_URL = os.environ.get("BASE_URL", ${quotePythonString(model.baseUrl)})`,
    'EXPLICIT_WAIT_SECONDS = int(os.environ.get("EXPLICIT_WAIT_SECONDS", "15"))',
    '',
    '',
    'def get_test_password() -> str:',
    '    return os.environ["TEST_PASSWORD"]',
    '',
  ].join('\n');

  const conftestContent = [
    '"""Pytest fixtures managing Selenium Chrome WebDriver lifecycle."""',
    'from collections.abc import Generator',
    'import pytest',
    'from selenium import webdriver',
    'from selenium.webdriver.remote.webdriver import WebDriver',
    `from workflows.${model.flowSlug}_workflow import ${model.flowPascal}Workflow`,
    '',
    '',
    '@pytest.fixture',
    'def driver() -> Generator[WebDriver, None, None]:',
    '    browser = webdriver.Chrome()',
    '    browser.maximize_window()',
    '    try:',
    '        yield browser',
    '    finally:',
    '        browser.quit()',
    '',
    '',
    '@pytest.fixture',
    `def workflow(driver: WebDriver) -> ${model.flowPascal}Workflow:`,
    `    return ${model.flowPascal}Workflow(driver)`,
    '',
  ].join('\n');

  const pytestIni = ['[pytest]', 'pythonpath = .', 'testpaths = tests', 'addopts = -v', ''].join(
    '\n'
  );

  const requirementsTxt = [
    'selenium>=4.20',
    'pytest>=8.0',
    'pytest-bdd>=7.2',
    'python-dotenv>=1.0',
    '',
  ].join('\n');

  const envExample = [
    `BASE_URL=${model.baseUrl}`,
    'EXPLICIT_WAIT_SECONDS=15',
    'TEST_PASSWORD=replace_with_test_password',
    '',
  ].join('\n');

  const readmeContent = [
    `# ${model.testName} (Selenium Python — pytest-bdd 3-Layer Architecture)`,
    '',
    '- **Layer 1 (Gherkin):** `features/*.feature`',
    '- **Layer 2b (Workflows & BDD Steps):** `workflows/` & `tests/test_*_steps.py`',
    '- **Layer 2a (Page Objects):** `pages/` (explicit `WebDriverWait`, iframe & `shadow_root` helpers)',
    '- **Layer 3 (Locators & Config):** `locators/` & `config/settings.py`',
    '',
    '## Quick Start',
    '',
    '```bash',
    'python3 -m venv .venv && source .venv/bin/activate',
    'pip install -r requirements.txt',
    `${model.hasSensitive ? 'TEST_PASSWORD="your-password" ' : ''}pytest`,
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
      description: 'Pytest WebDriver and Workflow fixtures',
    },
    {
      path: 'config/settings.py',
      content: settingsContent,
      layer: 'config',
      language: 'python',
      description: 'Wait timeout, Base URL, and TEST_PASSWORD settings',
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
      description: 'Pytest discovery configuration',
    },
    {
      path: 'requirements.txt',
      content: requirementsTxt,
      layer: 'config',
      language: 'text',
      description: 'Selenium 4 & pytest-bdd dependencies',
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
      description: 'Project architecture and execution instructions',
    },
  ];

  return {
    rootDir,
    framework: 'selenium-py',
    files,
  };
}
