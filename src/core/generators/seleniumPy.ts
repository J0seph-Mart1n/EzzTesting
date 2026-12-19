import type { GeneratorFn, LocatorBundle, RecordedStep } from '../types/ir';
import { quotePythonString, toPythonIdentifier } from '../../utils/stringEscape';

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

function resolveByTuple(step: RecordedStep): string {
  const loc = step.locators;
  if (!loc) {
    return '(By.TAG_NAME, "body")';
  }
  if (step.preferredStrategy === 'css' || loc.inShadowDom) {
    return `(By.CSS_SELECTOR, ${quotePythonString(loc.css)})`;
  }
  return `(By.XPATH, ${quotePythonString(loc.xpath)})`;
}

function resolveValueExpr(step: RecordedStep): string {
  if (step.isSensitive) {
    return 'os.environ["TEST_PASSWORD"]';
  }
  return quotePythonString(step.value ?? '');
}

function emitShadowLookup(
  loc: LocatorBundle,
  indent: string,
  varName: string
): string[] {
  const hops = loc.css
    .split(' >> ')
    .map((s) => s.trim())
    .filter(Boolean);

  const lines: string[] = [
    `${indent}# Shadow DOM warning: ${loc.shadowWarning ?? 'Traversing Shadow Root via CSS selectors'}`,
  ];

  const [firstHost, ...restHops] = hops;
  if (firstHost && restHops.length > 0) {
    lines.push(
      `${indent}${varName} = wait.until(EC.presence_of_element_located((By.CSS_SELECTOR, ${quotePythonString(firstHost)})))`
    );
    for (const nextSelector of restHops) {
      lines.push(
        `${indent}${varName} = ${varName}.shadow_root.find_element(By.CSS_SELECTOR, ${quotePythonString(nextSelector)})`
      );
    }
  } else {
    const selector = hops[0] ?? loc.css;
    lines.push(
      `${indent}# Locate shadow host and traverse .shadow_root for inner CSS selector`
    );
    lines.push(
      `${indent}${varName} = wait.until(EC.presence_of_element_located((By.CSS_SELECTOR, ${quotePythonString(selector)}))).shadow_root`
    );
  }

  return lines;
}

function emitElementLookup(
  step: RecordedStep,
  condition: 'clickable' | 'visible',
  indent: string,
  varName: string
): string[] {
  if (step.locators?.inShadowDom) {
    return emitShadowLookup(step.locators, indent, varName);
  }

  const ecFn =
    condition === 'clickable'
      ? 'EC.element_to_be_clickable'
      : 'EC.visibility_of_element_located';

  return [`${indent}${varName} = wait.until(${ecFn}(${resolveByTuple(step)}))`];
}

export const generateSeleniumPy: GeneratorFn = (steps, options) => {
  const fnName = toPythonIdentifier(options.testName, 'recorded_flow');
  const hasSensitive = steps.some((s) => s.isSensitive);
  const hasScreenshot = steps.some((s) => s.type === 'screenshot');
  const hasSelect = steps.some((s) => s.type === 'select');
  const hasDblClick = steps.some((s) => s.type === 'dblclick');
  const hasPress = steps.some((s) => s.type === 'press');

  const lines: string[] = [];
  if (hasSensitive || hasScreenshot) {
    lines.push('import os');
  }
  lines.push('from selenium import webdriver');
  lines.push('from selenium.webdriver.common.by import By');
  if (hasPress) {
    lines.push('from selenium.webdriver.common.keys import Keys');
  }
  if (hasDblClick) {
    lines.push('from selenium.webdriver.common.action_chains import ActionChains');
  }
  lines.push('from selenium.webdriver.support import expected_conditions as EC');
  if (hasSelect) {
    lines.push('from selenium.webdriver.support.ui import Select');
  }
  lines.push('from selenium.webdriver.support.ui import WebDriverWait');
  lines.push('');
  lines.push('');
  lines.push(`def test_${fnName}() -> None:`);
  lines.push('    driver = webdriver.Chrome()');
  lines.push('    wait = WebDriverWait(driver, 15)');
  lines.push('    try:');

  if (steps.length === 0) {
    lines.push('        # Record interactions in the browser to generate Selenium Python steps.');
    lines.push('        pass');
  }

  steps.forEach((step, idx) => {
    const varName = `el_${idx + 1}`;
    const frames = step.locators?.frameXPaths ?? [];
    const hasFrames = frames.length > 0;
    const baseIndent = '        ';
    const bodyIndent = hasFrames ? '            ' : baseIndent;

    if (hasFrames) {
      lines.push(`${baseIndent}try:`);
      for (const frameXPath of frames) {
        lines.push(
          `${bodyIndent}wait.until(EC.frame_to_be_available_and_switch_to_it((By.XPATH, ${quotePythonString(frameXPath)})))`
        );
      }
    }

    switch (step.type) {
      case 'navigate':
        lines.push(`${bodyIndent}driver.get(${quotePythonString(step.url ?? 'about:blank')})`);
        break;
      case 'goBack':
        lines.push(`${bodyIndent}driver.back()`);
        break;
      case 'goForward':
        lines.push(`${bodyIndent}driver.forward()`);
        break;
      case 'reload':
        lines.push(`${bodyIndent}driver.refresh()`);
        break;
      case 'click':
        lines.push(...emitElementLookup(step, 'clickable', bodyIndent, varName));
        lines.push(`${bodyIndent}${varName}.click()`);
        break;
      case 'dblclick':
        lines.push(...emitElementLookup(step, 'clickable', bodyIndent, varName));
        lines.push(`${bodyIndent}ActionChains(driver).double_click(${varName}).perform()`);
        break;
      case 'fill':
        lines.push(...emitElementLookup(step, 'visible', bodyIndent, varName));
        lines.push(`${bodyIndent}${varName}.clear()`);
        lines.push(`${bodyIndent}${varName}.send_keys(${resolveValueExpr(step)})`);
        break;
      case 'select':
        lines.push(...emitElementLookup(step, 'visible', bodyIndent, varName));
        lines.push(
          `${bodyIndent}Select(${varName}).select_by_value(${quotePythonString(step.value ?? '')})`
        );
        break;
      case 'check':
        lines.push(...emitElementLookup(step, 'clickable', bodyIndent, varName));
        lines.push(`${bodyIndent}if not ${varName}.is_selected():`);
        lines.push(`${bodyIndent}    ${varName}.click()`);
        break;
      case 'uncheck':
        lines.push(...emitElementLookup(step, 'clickable', bodyIndent, varName));
        lines.push(`${bodyIndent}if ${varName}.is_selected():`);
        lines.push(`${bodyIndent}    ${varName}.click()`);
        break;
      case 'press': {
        const keyExpr =
          SELENIUM_PY_KEYS[step.key ?? 'Enter'] ?? quotePythonString(step.key ?? 'Enter');
        lines.push(...emitElementLookup(step, 'visible', bodyIndent, varName));
        lines.push(`${bodyIndent}${varName}.send_keys(${keyExpr})`);
        break;
      }
      case 'scroll': {
        const x = Math.round(step.scrollX ?? 0);
        const y = Math.round(step.scrollY ?? 0);
        lines.push(
          `${bodyIndent}driver.execute_script("window.scrollTo(arguments[0], arguments[1]);", ${x}, ${y})`
        );
        break;
      }
      case 'screenshot': {
        const filename = step.value?.trim() || 'screenshot.png';
        lines.push(`${bodyIndent}os.makedirs("screenshots", exist_ok=True)`);
        lines.push(
          `${bodyIndent}driver.save_screenshot(${quotePythonString(`screenshots/${filename}`)})`
        );
        break;
      }
      case 'openNewTab':
        lines.push(`${bodyIndent}driver.switch_to.new_window("tab")`);
        lines.push(`${bodyIndent}driver.get(${quotePythonString(step.url ?? 'about:blank')})`);
        break;
      case 'switchWindow': {
        const idx = Math.max(0, Math.round(step.windowIndex ?? 0));
        lines.push(`${bodyIndent}wait.until(lambda d: len(d.window_handles) > ${idx})`);
        lines.push(`${bodyIndent}driver.switch_to.window(driver.window_handles[${idx}])`);
        break;
      }
      case 'closeWindow':
        lines.push(`${bodyIndent}driver.close()`);
        lines.push(`${bodyIndent}if driver.window_handles:`);
        lines.push(`${bodyIndent}    driver.switch_to.window(driver.window_handles[-1])`);
        break;
      case 'assertVisible':
        lines.push(...emitElementLookup(step, 'visible', bodyIndent, varName));
        lines.push(`${bodyIndent}assert ${varName}.is_displayed()`);
        break;
      case 'assertText':
        lines.push(...emitElementLookup(step, 'visible', bodyIndent, varName));
        lines.push(
          `${bodyIndent}assert ${varName}.text.strip() == ${quotePythonString(step.value ?? '')}`
        );
        break;
      case 'assertValue':
        lines.push(...emitElementLookup(step, 'visible', bodyIndent, varName));
        lines.push(
          `${bodyIndent}assert ${varName}.get_attribute("value") == ${resolveValueExpr(step)}`
        );
        break;
    }

    if (hasFrames) {
      lines.push(`${baseIndent}finally:`);
      lines.push(`${bodyIndent}driver.switch_to.default_content()`);
    }
  });

  lines.push('    finally:');
  lines.push('        driver.quit()');
  lines.push('');

  return lines.join('\n');
};
