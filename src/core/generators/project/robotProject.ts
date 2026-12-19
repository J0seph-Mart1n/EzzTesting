import type { GeneratorOptions, RecordedStep } from '../../types/ir';
import { escapeRobotArg } from '../../../utils/stringEscape';
import {
  buildSemanticProjectModel,
  type GeneratedProjectBundle,
  type GeneratedProjectFile,
  type LocatorSymbol,
  type PageModel,
  type SemanticStep,
} from './semanticModel';

const SEP = '    ';

const ROBOT_SELENIUM_KEYS: Record<string, string> = {
  Enter: 'RETURN',
  Escape: 'ESCAPE',
  Tab: 'TAB',
  Backspace: 'BACK_SPACE',
  ArrowDown: 'ARROW_DOWN',
  ArrowUp: 'ARROW_UP',
  ArrowLeft: 'ARROW_LEFT',
  ArrowRight: 'ARROW_RIGHT',
};

function formatBrowserLocator(symbol: LocatorSymbol): string {
  const loc = symbol.locators;
  let target: string;
  if (loc.inShadowDom) {
    target = loc.css;
  } else if (symbol.preferredStrategy === 'aria' && loc.aria) {
    target = loc.aria;
  } else if (symbol.preferredStrategy === 'css') {
    target = `css=${loc.css}`;
  } else {
    target = `xpath=${loc.xpath}`;
  }

  if (loc.frameXPaths.length > 0) {
    const chain = loc.frameXPaths.map((xp) => `xpath=${xp}`).join(' >>> ');
    return `${chain} >>> ${target}`;
  }
  return target;
}

function formatSeleniumLocator(symbol: LocatorSymbol): string {
  const loc = symbol.locators;
  if (loc.inShadowDom) {
    const css = loc.css
      .split(' >> ')
      .map((s) => s.trim())
      .filter(Boolean)
      .join(' ');
    return `css:${css}`;
  }
  if (symbol.preferredStrategy === 'css') {
    return `css:${loc.css}`;
  }
  return `xpath:${loc.xpath}`;
}

function locVarName(pageSlug: string, symbol: LocatorSymbol): string {
  return `\${LOC_${pageSlug.toUpperCase()}_${symbol.constName}}`;
}

function frameVarName(pageSlug: string, symbol: LocatorSymbol, idx: number): string {
  return `\${FRAME_${pageSlug.toUpperCase()}_${symbol.constName}_${idx + 1}}`;
}

function buildLocatorsResource(
  page: PageModel,
  mode: 'browser' | 'selenium'
): GeneratedProjectFile {
  const lines: string[] = [
    '*** Settings ***',
    `Documentation${SEP}Layer 3 — Locator repository for ${page.humanName}.`,
    '',
    '*** Variables ***',
  ];

  if (page.locators.length === 0) {
    lines.push(`# No element locators recorded on ${page.humanName} yet.`);
  }

  for (const symbol of page.locators) {
    if (symbol.locators.inShadowDom) {
      lines.push(
        `# Shadow DOM warning: ${symbol.locators.shadowWarning ?? 'Using CSS fallback selector.'}`
      );
    }
    const rawValue =
      mode === 'browser' ? formatBrowserLocator(symbol) : formatSeleniumLocator(symbol);
    lines.push(`${locVarName(page.slug, symbol)}${SEP}${escapeRobotArg(rawValue)}`);

    if (mode === 'selenium' && symbol.locators.frameXPaths.length > 0) {
      symbol.locators.frameXPaths.forEach((frameXp, idx) => {
        lines.push(
          `${frameVarName(page.slug, symbol, idx)}${SEP}${escapeRobotArg(`xpath:${frameXp}`)}`
        );
      });
    }
  }

  lines.push('');
  return {
    path: `locators/${page.slug}_locators.resource`,
    content: lines.join('\n'),
    layer: 'locators',
    language: 'robot',
    description: `Layer 3 XPath/CSS locator variables for ${page.humanName}`,
  };
}

function buildCommonKeywords(mode: 'browser' | 'selenium'): GeneratedProjectFile {
  if (mode === 'browser') {
    const content = [
      '*** Settings ***',
      `Documentation${SEP}Shared Layer 2 base browser lifecycle and utility keywords (Browser Library).`,
      `Library${SEP}Browser`,
      `Resource${SEP}../config/config.resource`,
      '',
      '*** Keywords ***',
      'Open Test Session',
      `${SEP}New Browser${SEP}\${BROWSER}${SEP}headless=\${HEADLESS}`,
      `${SEP}New Context${SEP}viewport={'width': 1440, 'height': 900}`,
      `${SEP}New Page${SEP}\${BASE_URL}`,
      '',
      'Navigate To URL',
      `${SEP}[Arguments]${SEP}\${url}`,
      `${SEP}Go To${SEP}\${url}`,
      '',
      'Navigate Back',
      `${SEP}Go Back`,
      '',
      'Navigate Forward',
      `${SEP}Go Forward`,
      '',
      'Refresh Current Page',
      `${SEP}Reload`,
      '',
      'Scroll Page To',
      `${SEP}[Arguments]${SEP}\${x}${SEP}\${y}`,
      `${SEP}Scroll To${SEP}vertical=\${y}${SEP}horizontal=\${x}`,
      '',
      'Capture Named Screenshot',
      `${SEP}[Arguments]${SEP}\${filename}`,
      `${SEP}Take Screenshot${SEP}filename=\${filename}${SEP}fullPage=True`,
      '',
      'Switch To New Browser Window',
      `${SEP}Switch Page${SEP}NEW`,
      '',
      'Open New Browser Tab',
      `${SEP}[Arguments]${SEP}\${url}`,
      `${SEP}New Page${SEP}\${url}`,
      '',
      'Switch To Browser Window Index',
      `${SEP}[Arguments]${SEP}\${index}`,
      `${SEP}@{page_ids}=${SEP}Get Page Ids`,
      `${SEP}Switch Page${SEP}\${page_ids}[\${index}]`,
      '',
      'Close Active Browser Window',
      `${SEP}Close Page`,
      '',
      'Close Test Session',
      `${SEP}Close Browser`,
      '',
    ].join('\n');

    return {
      path: 'keywords/common_keywords.resource',
      content,
      layer: 'actions',
      language: 'robot',
      description: 'Shared Browser Library lifecycle & navigation keywords',
    };
  }

  const content = [
    '*** Settings ***',
    `Documentation${SEP}Shared Layer 2 base browser lifecycle and explicit-wait wrappers (SeleniumLibrary).`,
    `Library${SEP}SeleniumLibrary`,
    `Resource${SEP}../config/config.resource`,
    '',
    '*** Keywords ***',
    'Open Test Session',
    `${SEP}Open Browser${SEP}\${BASE_URL}${SEP}\${BROWSER}`,
    `${SEP}Maximize Browser Window`,
    `${SEP}Set Selenium Timeout${SEP}\${EXPLICIT_WAIT}`,
    '',
    'Navigate To URL',
    `${SEP}[Arguments]${SEP}\${url}`,
    `${SEP}Go To${SEP}\${url}`,
    '',
    'Navigate Back',
    `${SEP}Go Back`,
    '',
    'Navigate Forward',
    `${SEP}Execute Javascript${SEP}window.history.forward();`,
    '',
    'Refresh Current Page',
    `${SEP}Reload Page`,
    '',
    'Scroll Page To',
    `${SEP}[Arguments]${SEP}\${x}${SEP}\${y}`,
    `${SEP}Execute Javascript${SEP}window.scrollTo(\${x}, \${y});`,
    '',
    'Capture Named Screenshot',
    `${SEP}[Arguments]${SEP}\${filename}`,
    `${SEP}Capture Page Screenshot${SEP}\${filename}`,
    '',
    'Switch To Main Browser Window',
    `${SEP}Switch Window${SEP}MAIN`,
    '',
    'Switch To New Browser Window',
    `${SEP}Switch Window${SEP}NEW`,
    '',
    'Open New Browser Tab',
    `${SEP}[Arguments]${SEP}\${url}`,
    `${SEP}Execute Javascript${SEP}window.open('about:blank', '_blank');`,
    `${SEP}Switch Window${SEP}NEW`,
    `${SEP}Go To${SEP}\${url}`,
    '',
    'Switch To Browser Window Index',
    `${SEP}[Arguments]${SEP}\${index}`,
    `${SEP}@{handles}=${SEP}Get Window Handles`,
    `${SEP}Switch Window${SEP}\${handles}[\${index}]`,
    '',
    'Close Active Browser Window',
    `${SEP}Close Window`,
    '',
    'Wait And Click Element',
    `${SEP}[Arguments]${SEP}\${locator}`,
    `${SEP}Wait Until Element Is Visible${SEP}\${locator}${SEP}\${EXPLICIT_WAIT}`,
    `${SEP}Click Element${SEP}\${locator}`,
    '',
    'Wait And Input Text',
    `${SEP}[Arguments]${SEP}\${locator}${SEP}\${value}`,
    `${SEP}Wait Until Element Is Visible${SEP}\${locator}${SEP}\${EXPLICIT_WAIT}`,
    `${SEP}Input Text${SEP}\${locator}${SEP}\${value}`,
    '',
    'Wait And Input Password',
    `${SEP}[Arguments]${SEP}\${locator}${SEP}\${secret}`,
    `${SEP}Wait Until Element Is Visible${SEP}\${locator}${SEP}\${EXPLICIT_WAIT}`,
    `${SEP}Input Password${SEP}\${locator}${SEP}\${secret}`,
    '',
    'Close Test Session',
    `${SEP}Close Browser`,
    '',
  ].join('\n');

  return {
    path: 'keywords/common_keywords.resource',
    content,
    layer: 'actions',
    language: 'robot',
    description: 'Shared SeleniumLibrary lifecycle & explicit-wait wrappers',
  };
}

function actionKeywordTitle(page: PageModel, s: SemanticStep): string {
  return `${page.humanName} - ${s.actionHuman}`;
}

function buildPageActionsResource(
  page: PageModel,
  mode: 'browser' | 'selenium'
): GeneratedProjectFile {
  const lines: string[] = [
    '*** Settings ***',
    `Documentation${SEP}Layer 2a — Atomic page-action keywords for ${page.humanName}.`,
    mode === 'browser' ? `Library${SEP}Browser` : `Library${SEP}SeleniumLibrary`,
    `Resource${SEP}../../config/config.resource`,
    `Resource${SEP}../common_keywords.resource`,
    `Resource${SEP}../../locators/${page.slug}_locators.resource`,
    '',
    '*** Keywords ***',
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
    const kwName = actionKeywordTitle(page, item);
    if (emitted.has(kwName)) {
      continue;
    }
    emitted.add(kwName);

    const symbol = item.locator;
    const varRef = symbol ? locVarName(page.slug, symbol) : 'css:body';
    const frames = symbol?.locators.frameXPaths ?? [];

    lines.push(kwName);

    const takesValueArg =
      !item.step.isSensitive &&
      (item.step.type === 'fill' ||
        item.step.type === 'select' ||
        item.step.type === 'assertText' ||
        item.step.type === 'assertValue');

    if (takesValueArg) {
      lines.push(`${SEP}[Arguments]${SEP}\${value}`);
    }

    if (symbol?.locators.inShadowDom) {
      lines.push(
        `${SEP}# Shadow DOM warning: ${symbol.locators.shadowWarning ?? 'Using CSS selector fallback.'}`
      );
    }

    if (mode === 'selenium' && symbol && frames.length > 0) {
      frames.forEach((_, idx) => {
        const fVar = frameVarName(page.slug, symbol, idx);
        lines.push(`${SEP}Wait Until Element Is Visible${SEP}${fVar}${SEP}\${EXPLICIT_WAIT}`);
        lines.push(`${SEP}Select Frame${SEP}${fVar}`);
      });
    }

    if (mode === 'browser') {
      switch (item.step.type) {
        case 'click':
          lines.push(`${SEP}Click${SEP}${varRef}`);
          break;
        case 'dblclick':
          lines.push(`${SEP}Click With Options${SEP}${varRef}${SEP}clickCount=2`);
          break;
        case 'fill':
          lines.push(
            `${SEP}Fill Text${SEP}${varRef}${SEP}${item.step.isSensitive ? '%{TEST_PASSWORD}' : '${value}'}`
          );
          break;
        case 'select':
          lines.push(`${SEP}Select Options By${SEP}${varRef}${SEP}value${SEP}\${value}`);
          break;
        case 'check':
          lines.push(`${SEP}Check Checkbox${SEP}${varRef}`);
          break;
        case 'uncheck':
          lines.push(`${SEP}Uncheck Checkbox${SEP}${varRef}`);
          break;
        case 'press':
          lines.push(
            `${SEP}Press Keys${SEP}${varRef}${SEP}${escapeRobotArg(item.step.key ?? 'Enter')}`
          );
          break;
        case 'assertVisible':
          lines.push(`${SEP}Wait For Elements State${SEP}${varRef}${SEP}visible`);
          break;
        case 'assertText':
          lines.push(`${SEP}Get Text${SEP}${varRef}${SEP}==${SEP}\${value}`);
          break;
        case 'assertValue':
          lines.push(
            `${SEP}Get Property${SEP}${varRef}${SEP}value${SEP}==${SEP}${item.step.isSensitive ? '%{TEST_PASSWORD}' : '${value}'}`
          );
          break;
      }
    } else {
      switch (item.step.type) {
        case 'click':
          lines.push(`${SEP}Wait And Click Element${SEP}${varRef}`);
          break;
        case 'dblclick':
          lines.push(`${SEP}Wait Until Element Is Visible${SEP}${varRef}${SEP}\${EXPLICIT_WAIT}`);
          lines.push(`${SEP}Double Click Element${SEP}${varRef}`);
          break;
        case 'fill':
          if (item.step.isSensitive) {
            lines.push(`${SEP}Wait And Input Password${SEP}${varRef}${SEP}%{TEST_PASSWORD}`);
          } else {
            lines.push(`${SEP}Wait And Input Text${SEP}${varRef}${SEP}\${value}`);
          }
          break;
        case 'select':
          lines.push(`${SEP}Wait Until Element Is Visible${SEP}${varRef}${SEP}\${EXPLICIT_WAIT}`);
          lines.push(`${SEP}Select From List By Value${SEP}${varRef}${SEP}\${value}`);
          break;
        case 'check':
          lines.push(`${SEP}Wait Until Element Is Visible${SEP}${varRef}${SEP}\${EXPLICIT_WAIT}`);
          lines.push(`${SEP}Select Checkbox${SEP}${varRef}`);
          break;
        case 'uncheck':
          lines.push(`${SEP}Wait Until Element Is Visible${SEP}${varRef}${SEP}\${EXPLICIT_WAIT}`);
          lines.push(`${SEP}Unselect Checkbox${SEP}${varRef}`);
          break;
        case 'press': {
          const keyName =
            ROBOT_SELENIUM_KEYS[item.step.key ?? 'Enter'] ??
            escapeRobotArg(item.step.key ?? 'RETURN');
          lines.push(`${SEP}Wait Until Element Is Visible${SEP}${varRef}${SEP}\${EXPLICIT_WAIT}`);
          lines.push(`${SEP}Press Keys${SEP}${varRef}${SEP}${keyName}`);
          break;
        }
        case 'assertVisible':
          lines.push(`${SEP}Wait Until Element Is Visible${SEP}${varRef}${SEP}\${EXPLICIT_WAIT}`);
          lines.push(`${SEP}Element Should Be Visible${SEP}${varRef}`);
          break;
        case 'assertText':
          lines.push(`${SEP}Wait Until Element Is Visible${SEP}${varRef}${SEP}\${EXPLICIT_WAIT}`);
          lines.push(`${SEP}Element Text Should Be${SEP}${varRef}${SEP}\${value}`);
          break;
        case 'assertValue':
          lines.push(`${SEP}Wait Until Element Is Visible${SEP}${varRef}${SEP}\${EXPLICIT_WAIT}`);
          lines.push(
            `${SEP}Textfield Value Should Be${SEP}${varRef}${SEP}${item.step.isSensitive ? '%{TEST_PASSWORD}' : '${value}'}`
          );
          break;
      }
    }

    if (mode === 'selenium' && frames.length > 0) {
      lines.push(`${SEP}Unselect Frame`);
    }

    lines.push('');
  }

  if (emitted.size === 0) {
    lines.push(`# Record interactions on ${page.humanName} to populate atomic keywords.`);
    lines.push('');
  }

  return {
    path: `keywords/actions/${page.slug}_actions.resource`,
    content: lines.join('\n'),
    layer: 'actions',
    language: 'robot',
    description: `Layer 2a atomic action keywords for ${page.humanName}`,
  };
}

function buildWorkflowResource(
  pages: PageModel[],
  steps: SemanticStep[],
  flowSlug: string,
  mode: 'browser' | 'selenium'
): GeneratedProjectFile {
  const pageBySlug = new Map(pages.map((p) => [p.slug, p]));
  const lines: string[] = [
    '*** Settings ***',
    `Documentation${SEP}Layer 2b — Business-level Gherkin workflow keywords composing atomic page actions.`,
    `Resource${SEP}../common_keywords.resource`,
    ...pages.map((p) => `Resource${SEP}../actions/${p.slug}_actions.resource`),
    '',
    '*** Keywords ***',
  ];

  const definedKeywords = new Set<string>();
  const seenWindows = new Set<number>([0]);

  for (const item of steps) {
    const gherkinName = item.gherkinSentence;
    if (definedKeywords.has(gherkinName)) {
      continue;
    }
    definedKeywords.add(gherkinName);

    lines.push(gherkinName);

    if (item.step.type === 'navigate') {
      lines.push(`${SEP}Navigate To URL${SEP}${escapeRobotArg(item.step.url ?? 'about:blank')}`);
      lines.push('');
      continue;
    }

    if (item.step.type === 'goBack') {
      lines.push(`${SEP}Navigate Back`);
      lines.push('');
      continue;
    }

    if (item.step.type === 'goForward') {
      lines.push(`${SEP}Navigate Forward`);
      lines.push('');
      continue;
    }

    if (item.step.type === 'reload') {
      lines.push(`${SEP}Refresh Current Page`);
      lines.push('');
      continue;
    }

    if (item.step.type === 'scroll') {
      const x = Math.round(item.step.scrollX ?? 0);
      const y = Math.round(item.step.scrollY ?? 0);
      lines.push(`${SEP}Scroll Page To${SEP}${x}${SEP}${y}`);
      lines.push('');
      continue;
    }

    if (item.step.type === 'screenshot') {
      const rawName = item.step.value?.trim() || 'screenshot.png';
      const argName = mode === 'browser' ? rawName.replace(/\.png$/i, '') : rawName;
      lines.push(`${SEP}Capture Named Screenshot${SEP}${escapeRobotArg(argName)}`);
      lines.push('');
      continue;
    }

    if (item.step.type === 'openNewTab') {
      const idx = Math.max(0, Math.round(item.step.windowIndex ?? seenWindows.size));
      seenWindows.add(idx);
      lines.push(`${SEP}Open New Browser Tab${SEP}${escapeRobotArg(item.step.url ?? 'about:blank')}`);
      lines.push('');
      continue;
    }

    if (item.step.type === 'switchWindow') {
      const idx = Math.max(0, Math.round(item.step.windowIndex ?? 0));
      if (mode === 'selenium' && idx === 0) {
        lines.push(`${SEP}Switch To Main Browser Window`);
      } else if (!seenWindows.has(idx) && idx > 0) {
        seenWindows.add(idx);
        lines.push(`${SEP}Switch To New Browser Window`);
      } else {
        lines.push(`${SEP}Switch To Browser Window Index${SEP}${idx}`);
      }
      lines.push('');
      continue;
    }

    if (item.step.type === 'closeWindow') {
      lines.push(`${SEP}Close Active Browser Window`);
      lines.push('');
      continue;
    }

    const page = pageBySlug.get(item.pageSlug);
    if (!page) {
      lines.push('');
      continue;
    }

    const actionKw = actionKeywordTitle(page, item);
    const passesValue =
      !item.step.isSensitive &&
      (item.step.type === 'fill' ||
        item.step.type === 'select' ||
        item.step.type === 'assertText' ||
        item.step.type === 'assertValue');

    if (passesValue) {
      lines.push(`${SEP}${actionKw}${SEP}${escapeRobotArg(item.step.value ?? '')}`);
    } else {
      lines.push(`${SEP}${actionKw}`);
    }
    lines.push('');
  }

  if (definedKeywords.size === 0) {
    lines.push('the user opens the target application');
    lines.push(`${SEP}Navigate To URL${SEP}\${BASE_URL}`);
    lines.push('');
  }

  return {
    path: `keywords/workflows/${flowSlug}_workflows.resource`,
    content: lines.join('\n'),
    layer: 'workflow',
    language: 'robot',
    description: 'Layer 2b business workflow keywords backing top-level Gherkin steps',
  };
}

function buildRobotTestSuite(
  testName: string,
  flowSlug: string,
  steps: SemanticStep[]
): GeneratedProjectFile {
  const lines: string[] = [
    '*** Settings ***',
    `Documentation${SEP}Layer 1 — Top-level Gherkin BDD scenario for ${testName}.`,
    `Resource${SEP}../keywords/common_keywords.resource`,
    `Resource${SEP}../keywords/workflows/${flowSlug}_workflows.resource`,
    `Test Setup${SEP}Open Test Session`,
    `Test Teardown${SEP}Close Test Session`,
    '',
    '*** Test Cases ***',
    testName,
    `${SEP}[Documentation]${SEP}End-to-end Gherkin acceptance scenario generated by EzzTesting Recorder.`,
    `${SEP}[Tags]${SEP}smoke${SEP}e2e`,
  ];

  if (steps.length === 0) {
    lines.push(`${SEP}Given the user opens the target application`);
  } else {
    for (const item of steps) {
      lines.push(`${SEP}${item.gherkinKeyword} ${item.gherkinSentence}`);
    }
  }

  lines.push('');

  return {
    path: `tests/${flowSlug}.robot`,
    content: lines.join('\n'),
    layer: 'gherkin',
    language: 'robot',
    description: 'Layer 1 Gherkin (Given/When/Then) acceptance test suite',
  };
}

export function generateRobotProject(
  steps: readonly RecordedStep[],
  options: GeneratorOptions,
  mode: 'browser' | 'selenium'
): GeneratedProjectBundle {
  const model = buildSemanticProjectModel(steps, options.testName);
  const framework = mode === 'browser' ? 'robot-browser' : 'robot-selenium';
  const rootDir = `${model.flowSlug}-${framework}`;

  const configContent = [
    '*** Settings ***',
    `Documentation${SEP}Environment configuration for ${model.testName}.`,
    '',
    '*** Variables ***',
    `\${BASE_URL}${SEP}${escapeRobotArg(model.baseUrl)}`,
    mode === 'browser'
      ? `\${BROWSER}${SEP}chromium`
      : `\${BROWSER}${SEP}chrome`,
    ...(mode === 'browser' ? [`\${HEADLESS}${SEP}False`] : [`\${EXPLICIT_WAIT}${SEP}15s`]),
    '',
  ].join('\n');

  const requirementsContent =
    mode === 'browser'
      ? ['robotframework>=7.0', 'robotframework-browser>=18.0', ''].join('\n')
      : ['robotframework>=7.0', 'robotframework-seleniumlibrary>=6.5', 'selenium>=4.20', ''].join(
          '\n'
        );

  const envExample = [
    '# Copy to .env or export in your shell before running sensitive flows',
    'TEST_PASSWORD=replace_with_test_password',
    '',
  ].join('\n');

  const readmeContent = [
    `# ${model.testName} (${mode === 'browser' ? 'Robot Framework — Browser Library' : 'Robot Framework — SeleniumLibrary'})`,
    '',
    'Generated by **EzzTesting Recorder** with a production 3-layer architecture:',
    '',
    '- **Layer 1 (Top — Gherkin):** `tests/` contains pure `Given / When / Then / And` acceptance scenarios.',
    '- **Layer 2b (Workflows):** `keywords/workflows/` translates Gherkin steps into reusable business workflows.',
    '- **Layer 2a (Atomic Actions):** `keywords/actions/` encapsulates page-level interactions, explicit waits, and iframe/Shadow DOM handling.',
    '- **Layer 3 (Locators & Config):** `locators/` isolates all XPath/CSS variables; `config/config.resource` holds browser & URL settings.',
    '',
    '## Quick Start',
    '',
    '```bash',
    'python3 -m venv .venv && source .venv/bin/activate',
    'pip install -r requirements.txt',
    ...(mode === 'browser' ? ['rfbrowser init chromium'] : []),
    `${model.hasSensitive ? 'TEST_PASSWORD="your-password" ' : ''}robot -d results tests/${model.flowSlug}.robot`,
    '```',
    '',
  ].join('\n');

  const files: GeneratedProjectFile[] = [
    buildRobotTestSuite(model.testName, model.flowSlug, model.steps),
    buildWorkflowResource(model.pages, model.steps, model.flowSlug, mode),
    ...model.pages.map((p) => buildPageActionsResource(p, mode)),
    buildCommonKeywords(mode),
    ...model.pages.map((p) => buildLocatorsResource(p, mode)),
    {
      path: 'config/config.resource',
      content: configContent,
      layer: 'config',
      language: 'robot',
      description: 'Browser, URL, and timeout configuration variables',
    },
    {
      path: 'requirements.txt',
      content: requirementsContent,
      layer: 'config',
      language: 'text',
      description: 'Python & Robot Framework dependencies',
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
    framework,
    files,
  };
}
