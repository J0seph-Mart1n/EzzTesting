import type { GeneratorFn, RecordedStep } from '../types/ir';
import { escapeRobotArg } from '../../utils/stringEscape';

const SEP = '    ';

function buildBrowserSelector(step: RecordedStep): string {
  const loc = step.locators;
  if (!loc) {
    return 'css=body';
  }

  let target: string;
  if (loc.inShadowDom) {
    target = loc.css;
  } else if (step.preferredStrategy === 'aria' && loc.aria) {
    target = loc.aria;
  } else if (step.preferredStrategy === 'css') {
    target = `css=${loc.css}`;
  } else {
    target = `xpath=${loc.xpath}`;
  }

  if (loc.frameXPaths.length > 0) {
    const frameChain = loc.frameXPaths.map((xp) => `xpath=${xp}`).join(' >>> ');
    return `${frameChain} >>> ${target}`;
  }

  return target;
}

function resolveRobotValue(step: RecordedStep): string {
  if (step.isSensitive) {
    return '%{TEST_PASSWORD}';
  }
  return escapeRobotArg(step.value ?? '');
}

export const generateRobotBrowser: GeneratorFn = (steps, options) => {
  const testName = options.testName.trim() || 'Recorded Browser Flow';
  const lines: string[] = [
    '*** Settings ***',
    `Library${SEP}Browser`,
    '',
    '*** Test Cases ***',
    testName,
    `${SEP}New Browser${SEP}chromium${SEP}headless=False`,
  ];

  const firstNavigateIdx = steps.findIndex((s) => s.type === 'navigate');
  let openedPage = false;
  const seenWindows = new Set<number>([0]);

  if (steps.length === 0) {
    lines.push(`${SEP}# Record interactions in the browser to generate Robot Browser steps.`);
    lines.push(`${SEP}New Page${SEP}about:blank`);
    lines.push(`${SEP}[Teardown]${SEP}Close Browser`);
    lines.push('');
    return lines.join('\n');
  }

  if (firstNavigateIdx !== 0) {
    const initialUrl =
      firstNavigateIdx > 0 ? (steps[firstNavigateIdx]?.url ?? 'about:blank') : 'about:blank';
    lines.push(`${SEP}New Page${SEP}${escapeRobotArg(initialUrl)}`);
    openedPage = true;
  }

  steps.forEach((step, idx) => {
    if (step.locators?.inShadowDom) {
      lines.push(
        `${SEP}# Shadow DOM: ${step.locators.shadowWarning ?? 'Using CSS fallback selector'}`
      );
    }

    const selector = escapeRobotArg(buildBrowserSelector(step));

    switch (step.type) {
      case 'navigate':
        if (!openedPage && idx === firstNavigateIdx) {
          lines.push(`${SEP}New Page${SEP}${escapeRobotArg(step.url ?? 'about:blank')}`);
          openedPage = true;
        } else {
          lines.push(`${SEP}Go To${SEP}${escapeRobotArg(step.url ?? 'about:blank')}`);
        }
        break;
      case 'goBack':
        lines.push(`${SEP}Go Back`);
        break;
      case 'goForward':
        lines.push(`${SEP}Go Forward`);
        break;
      case 'reload':
        lines.push(`${SEP}Reload`);
        break;
      case 'click':
        lines.push(`${SEP}Click${SEP}${selector}`);
        break;
      case 'dblclick':
        lines.push(`${SEP}Click With Options${SEP}${selector}${SEP}clickCount=2`);
        break;
      case 'fill':
        lines.push(`${SEP}Fill Text${SEP}${selector}${SEP}${resolveRobotValue(step)}`);
        break;
      case 'select':
        lines.push(
          `${SEP}Select Options By${SEP}${selector}${SEP}value${SEP}${escapeRobotArg(step.value ?? '')}`
        );
        break;
      case 'check':
        lines.push(`${SEP}Check Checkbox${SEP}${selector}`);
        break;
      case 'uncheck':
        lines.push(`${SEP}Uncheck Checkbox${SEP}${selector}`);
        break;
      case 'press':
        if (step.locators) {
          lines.push(
            `${SEP}Press Keys${SEP}${selector}${SEP}${escapeRobotArg(step.key ?? 'Enter')}`
          );
        } else {
          lines.push(
            `${SEP}Keyboard Key${SEP}press${SEP}${escapeRobotArg(step.key ?? 'Enter')}`
          );
        }
        break;
      case 'scroll': {
        const x = Math.round(step.scrollX ?? 0);
        const y = Math.round(step.scrollY ?? 0);
        lines.push(`${SEP}Scroll To${SEP}vertical=${y}${SEP}horizontal=${x}`);
        break;
      }
      case 'screenshot': {
        const filename = (step.value?.trim() || 'screenshot.png').replace(/\.png$/i, '');
        lines.push(`${SEP}Take Screenshot${SEP}filename=${escapeRobotArg(filename)}${SEP}fullPage=True`);
        break;
      }
      case 'openNewTab': {
        const idx = Math.max(0, Math.round(step.windowIndex ?? seenWindows.size));
        seenWindows.add(idx);
        lines.push(`${SEP}New Page${SEP}${escapeRobotArg(step.url ?? 'about:blank')}`);
        break;
      }
      case 'switchWindow': {
        const idx = Math.max(0, Math.round(step.windowIndex ?? 0));
        if (!seenWindows.has(idx) && idx > 0) {
          seenWindows.add(idx);
          lines.push(`${SEP}Switch Page${SEP}NEW`);
        } else {
          lines.push(`${SEP}@{page_ids}=${SEP}Get Page Ids`);
          lines.push(`${SEP}Switch Page${SEP}\${page_ids}[${idx}]`);
        }
        break;
      }
      case 'closeWindow':
        lines.push(`${SEP}Close Page`);
        break;
      case 'assertVisible':
        lines.push(`${SEP}Wait For Elements State${SEP}${selector}${SEP}visible`);
        break;
      case 'assertText':
        lines.push(
          `${SEP}Get Text${SEP}${selector}${SEP}==${SEP}${escapeRobotArg(step.value ?? '')}`
        );
        break;
      case 'assertValue':
        lines.push(
          `${SEP}Get Property${SEP}${selector}${SEP}value${SEP}==${SEP}${resolveRobotValue(step)}`
        );
        break;
    }
  });

  lines.push(`${SEP}[Teardown]${SEP}Close Browser`);
  lines.push('');

  return lines.join('\n');
};
