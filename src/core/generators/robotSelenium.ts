import type { GeneratorFn, RecordedStep } from '../types/ir';
import { escapeRobotArg } from '../../utils/stringEscape';

const SEP = '    ';
const WAIT_TIMEOUT = '15s';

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

function buildSeleniumLocator(step: RecordedStep): string {
  const loc = step.locators;
  if (!loc) {
    return 'css:body';
  }
  if (loc.inShadowDom) {
    const inner = loc.css
      .split(' >> ')
      .map((s) => s.trim())
      .filter(Boolean)
      .join(' ');
    return `css:${inner}`;
  }
  if (step.preferredStrategy === 'css') {
    return `css:${loc.css}`;
  }
  return `xpath:${loc.xpath}`;
}

function resolveRobotValue(step: RecordedStep): string {
  if (step.isSensitive) {
    return '%{TEST_PASSWORD}';
  }
  return escapeRobotArg(step.value ?? '');
}

export const generateRobotSelenium: GeneratorFn = (steps, options) => {
  const testName = options.testName.trim() || 'Recorded Selenium Flow';
  const lines: string[] = [
    '*** Settings ***',
    `Library${SEP}SeleniumLibrary`,
    '',
    '*** Test Cases ***',
    testName,
  ];

  const firstNavigateIdx = steps.findIndex((s) => s.type === 'navigate');
  let openedBrowser = false;
  const seenWindows = new Set<number>([0]);

  if (steps.length === 0) {
    lines.push(`${SEP}# Record interactions in the browser to generate SeleniumLibrary steps.`);
    lines.push(`${SEP}Open Browser${SEP}about:blank${SEP}chrome`);
    lines.push(`${SEP}[Teardown]${SEP}Close Browser`);
    lines.push('');
    return lines.join('\n');
  }

  if (firstNavigateIdx !== 0) {
    const initialUrl =
      firstNavigateIdx > 0 ? (steps[firstNavigateIdx]?.url ?? 'about:blank') : 'about:blank';
    lines.push(`${SEP}Open Browser${SEP}${escapeRobotArg(initialUrl)}${SEP}chrome`);
    lines.push(`${SEP}Set Selenium Timeout${SEP}${WAIT_TIMEOUT}`);
    openedBrowser = true;
  }

  steps.forEach((step, idx) => {
    const frames = step.locators?.frameXPaths ?? [];

    if (step.locators?.inShadowDom) {
      lines.push(
        `${SEP}# Shadow DOM warning: ${step.locators.shadowWarning ?? 'Standard XPath cannot pierce Shadow DOM; verify shadow-root traversal in SeleniumLibrary.'}`
      );
    }

    for (const frameXPath of frames) {
      const frameLoc = escapeRobotArg(`xpath:${frameXPath}`);
      lines.push(`${SEP}Wait Until Element Is Visible${SEP}${frameLoc}${SEP}${WAIT_TIMEOUT}`);
      lines.push(`${SEP}Select Frame${SEP}${frameLoc}`);
    }

    const locator = escapeRobotArg(buildSeleniumLocator(step));

    switch (step.type) {
      case 'navigate':
        if (!openedBrowser && idx === firstNavigateIdx) {
          lines.push(
            `${SEP}Open Browser${SEP}${escapeRobotArg(step.url ?? 'about:blank')}${SEP}chrome`
          );
          lines.push(`${SEP}Set Selenium Timeout${SEP}${WAIT_TIMEOUT}`);
          openedBrowser = true;
        } else {
          lines.push(`${SEP}Go To${SEP}${escapeRobotArg(step.url ?? 'about:blank')}`);
        }
        break;
      case 'goBack':
        lines.push(`${SEP}Go Back`);
        break;
      case 'goForward':
        lines.push(`${SEP}Execute Javascript${SEP}window.history.forward();`);
        break;
      case 'reload':
        lines.push(`${SEP}Reload Page`);
        break;
      case 'click':
        lines.push(`${SEP}Wait Until Element Is Visible${SEP}${locator}${SEP}${WAIT_TIMEOUT}`);
        lines.push(`${SEP}Click Element${SEP}${locator}`);
        break;
      case 'dblclick':
        lines.push(`${SEP}Wait Until Element Is Visible${SEP}${locator}${SEP}${WAIT_TIMEOUT}`);
        lines.push(`${SEP}Double Click Element${SEP}${locator}`);
        break;
      case 'fill':
        lines.push(`${SEP}Wait Until Element Is Visible${SEP}${locator}${SEP}${WAIT_TIMEOUT}`);
        if (step.isSensitive) {
          lines.push(`${SEP}Input Password${SEP}${locator}${SEP}${resolveRobotValue(step)}`);
        } else {
          lines.push(`${SEP}Input Text${SEP}${locator}${SEP}${resolveRobotValue(step)}`);
        }
        break;
      case 'select':
        lines.push(`${SEP}Wait Until Element Is Visible${SEP}${locator}${SEP}${WAIT_TIMEOUT}`);
        lines.push(
          `${SEP}Select From List By Value${SEP}${locator}${SEP}${escapeRobotArg(step.value ?? '')}`
        );
        break;
      case 'check':
        lines.push(`${SEP}Wait Until Element Is Visible${SEP}${locator}${SEP}${WAIT_TIMEOUT}`);
        lines.push(`${SEP}Select Checkbox${SEP}${locator}`);
        break;
      case 'uncheck':
        lines.push(`${SEP}Wait Until Element Is Visible${SEP}${locator}${SEP}${WAIT_TIMEOUT}`);
        lines.push(`${SEP}Unselect Checkbox${SEP}${locator}`);
        break;
      case 'press': {
        const keyName = ROBOT_SELENIUM_KEYS[step.key ?? 'Enter'] ?? escapeRobotArg(step.key ?? 'RETURN');
        lines.push(`${SEP}Wait Until Element Is Visible${SEP}${locator}${SEP}${WAIT_TIMEOUT}`);
        lines.push(`${SEP}Press Keys${SEP}${locator}${SEP}${keyName}`);
        break;
      }
      case 'scroll': {
        const x = Math.round(step.scrollX ?? 0);
        const y = Math.round(step.scrollY ?? 0);
        lines.push(`${SEP}Execute Javascript${SEP}window.scrollTo(${x}, ${y});`);
        break;
      }
      case 'screenshot': {
        const filename = step.value?.trim() || 'screenshot.png';
        lines.push(`${SEP}Capture Page Screenshot${SEP}${escapeRobotArg(filename)}`);
        break;
      }
      case 'openNewTab': {
        const idx = Math.max(0, Math.round(step.windowIndex ?? seenWindows.size));
        seenWindows.add(idx);
        lines.push(`${SEP}Execute Javascript${SEP}window.open('about:blank', '_blank');`);
        lines.push(`${SEP}Switch Window${SEP}NEW`);
        lines.push(`${SEP}Go To${SEP}${escapeRobotArg(step.url ?? 'about:blank')}`);
        break;
      }
      case 'switchWindow': {
        const idx = Math.max(0, Math.round(step.windowIndex ?? 0));
        if (idx === 0) {
          lines.push(`${SEP}Switch Window${SEP}MAIN`);
        } else if (!seenWindows.has(idx)) {
          seenWindows.add(idx);
          lines.push(`${SEP}Switch Window${SEP}NEW`);
        } else {
          lines.push(`${SEP}@{handles}=${SEP}Get Window Handles`);
          lines.push(`${SEP}Switch Window${SEP}\${handles}[${idx}]`);
        }
        break;
      }
      case 'closeWindow':
        lines.push(`${SEP}Close Window`);
        break;
      case 'assertVisible':
        lines.push(`${SEP}Wait Until Element Is Visible${SEP}${locator}${SEP}${WAIT_TIMEOUT}`);
        lines.push(`${SEP}Element Should Be Visible${SEP}${locator}`);
        break;
      case 'assertText':
        lines.push(`${SEP}Wait Until Element Is Visible${SEP}${locator}${SEP}${WAIT_TIMEOUT}`);
        lines.push(
          `${SEP}Element Text Should Be${SEP}${locator}${SEP}${escapeRobotArg(step.value ?? '')}`
        );
        break;
      case 'assertValue':
        lines.push(`${SEP}Wait Until Element Is Visible${SEP}${locator}${SEP}${WAIT_TIMEOUT}`);
        lines.push(
          `${SEP}Textfield Value Should Be${SEP}${locator}${SEP}${resolveRobotValue(step)}`
        );
        break;
    }

    if (frames.length > 0) {
      lines.push(`${SEP}Unselect Frame`);
    }
  });

  lines.push(`${SEP}[Teardown]${SEP}Close Browser`);
  lines.push('');

  return lines.join('\n');
};
