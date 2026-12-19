import type { GeneratorFn, LocatorBundle, RecordedStep } from '../types/ir';
import { quoteJavaString, toJavaPascalCase } from '../../utils/stringEscape';

const SELENIUM_JAVA_KEYS: Record<string, string> = {
  Enter: 'Keys.ENTER',
  Escape: 'Keys.ESCAPE',
  Tab: 'Keys.TAB',
  Backspace: 'Keys.BACK_SPACE',
  ArrowDown: 'Keys.ARROW_DOWN',
  ArrowUp: 'Keys.ARROW_UP',
  ArrowLeft: 'Keys.ARROW_LEFT',
  ArrowRight: 'Keys.ARROW_RIGHT',
};

function resolveByExpr(step: RecordedStep): string {
  const loc = step.locators;
  if (!loc) {
    return 'By.tagName("body")';
  }
  if (step.preferredStrategy === 'css' || loc.inShadowDom) {
    return `By.cssSelector(${quoteJavaString(loc.css)})`;
  }
  return `By.xpath(${quoteJavaString(loc.xpath)})`;
}

function resolveValueExpr(step: RecordedStep): string {
  if (step.isSensitive) {
    return 'System.getenv("TEST_PASSWORD")';
  }
  return quoteJavaString(step.value ?? '');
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
    `${indent}// Shadow DOM warning: ${loc.shadowWarning ?? 'Traversing Shadow Root via CSS selectors'}`,
  ];

  const [firstHost, ...restHops] = hops;
  if (firstHost && restHops.length > 0) {
    lines.push(
      `${indent}WebElement ${varName} = wait.until(ExpectedConditions.presenceOfElementLocated(By.cssSelector(${quoteJavaString(firstHost)})));`
    );
    for (const nextSelector of restHops) {
      lines.push(
        `${indent}${varName} = ${varName}.getShadowRoot().findElement(By.cssSelector(${quoteJavaString(nextSelector)}));`
      );
    }
  } else {
    const selector = hops[0] ?? loc.css;
    lines.push(
      `${indent}WebElement ${varName} = wait.until(ExpectedConditions.presenceOfElementLocated(By.cssSelector(${quoteJavaString(selector)}))).getShadowRoot().findElement(By.cssSelector("*"));`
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

  const ecMethod =
    condition === 'clickable'
      ? 'ExpectedConditions.elementToBeClickable'
      : 'ExpectedConditions.visibilityOfElementLocated';

  return [`${indent}WebElement ${varName} = wait.until(${ecMethod}(${resolveByExpr(step)}));`];
}

export const generateSeleniumJava: GeneratorFn = (steps, options) => {
  const className = `${toJavaPascalCase(options.testName, 'RecordedFlow')}Test`;
  const hasSelect = steps.some((s) => s.type === 'select');
  const hasDblClick = steps.some((s) => s.type === 'dblclick');
  const hasPress = steps.some((s) => s.type === 'press');
  const hasAssert = steps.some(
    (s) => s.type === 'assertVisible' || s.type === 'assertText' || s.type === 'assertValue'
  );

  const lines: string[] = [
    'import java.time.Duration;',
    ...(hasAssert ? ['import org.junit.jupiter.api.Assertions;'] : []),
    'import org.junit.jupiter.api.Test;',
    'import org.openqa.selenium.By;',
    ...(hasPress ? ['import org.openqa.selenium.Keys;'] : []),
    'import org.openqa.selenium.WebDriver;',
    'import org.openqa.selenium.WebElement;',
    'import org.openqa.selenium.chrome.ChromeDriver;',
    ...(hasDblClick ? ['import org.openqa.selenium.interactions.Actions;'] : []),
    'import org.openqa.selenium.support.ui.ExpectedConditions;',
    ...(hasSelect ? ['import org.openqa.selenium.support.ui.Select;'] : []),
    'import org.openqa.selenium.support.ui.WebDriverWait;',
    '',
    `public class ${className} {`,
    '',
    '  @Test',
    '  public void runRecordedFlow() {',
    '    WebDriver driver = new ChromeDriver();',
    '    WebDriverWait wait = new WebDriverWait(driver, Duration.ofSeconds(15));',
    '    try {',
  ];

  if (steps.length === 0) {
    lines.push('      // Record interactions in the browser to generate Selenium Java steps.');
  }

  steps.forEach((step, idx) => {
    const varName = `el${idx + 1}`;
    const frames = step.locators?.frameXPaths ?? [];
    const hasFrames = frames.length > 0;
    const baseIndent = '      ';
    const bodyIndent = hasFrames ? '        ' : baseIndent;

    if (hasFrames) {
      lines.push(`${baseIndent}try {`);
      for (const frameXPath of frames) {
        lines.push(
          `${bodyIndent}wait.until(ExpectedConditions.frameToBeAvailableAndSwitchToIt(By.xpath(${quoteJavaString(frameXPath)})));`
        );
      }
    }

    switch (step.type) {
      case 'navigate':
        lines.push(`${bodyIndent}driver.get(${quoteJavaString(step.url ?? 'about:blank')});`);
        break;
      case 'click':
        lines.push(...emitElementLookup(step, 'clickable', bodyIndent, varName));
        lines.push(`${bodyIndent}${varName}.click();`);
        break;
      case 'dblclick':
        lines.push(...emitElementLookup(step, 'clickable', bodyIndent, varName));
        lines.push(`${bodyIndent}new Actions(driver).doubleClick(${varName}).perform();`);
        break;
      case 'fill':
        lines.push(...emitElementLookup(step, 'visible', bodyIndent, varName));
        lines.push(`${bodyIndent}${varName}.clear();`);
        lines.push(`${bodyIndent}${varName}.sendKeys(${resolveValueExpr(step)});`);
        break;
      case 'select':
        lines.push(...emitElementLookup(step, 'visible', bodyIndent, varName));
        lines.push(
          `${bodyIndent}new Select(${varName}).selectByValue(${quoteJavaString(step.value ?? '')});`
        );
        break;
      case 'check':
        lines.push(...emitElementLookup(step, 'clickable', bodyIndent, varName));
        lines.push(`${bodyIndent}if (!${varName}.isSelected()) {`);
        lines.push(`${bodyIndent}  ${varName}.click();`);
        lines.push(`${bodyIndent}}`);
        break;
      case 'uncheck':
        lines.push(...emitElementLookup(step, 'clickable', bodyIndent, varName));
        lines.push(`${bodyIndent}if (${varName}.isSelected()) {`);
        lines.push(`${bodyIndent}  ${varName}.click();`);
        lines.push(`${bodyIndent}}`);
        break;
      case 'press': {
        const keyExpr =
          SELENIUM_JAVA_KEYS[step.key ?? 'Enter'] ?? quoteJavaString(step.key ?? 'Enter');
        lines.push(...emitElementLookup(step, 'visible', bodyIndent, varName));
        lines.push(`${bodyIndent}${varName}.sendKeys(${keyExpr});`);
        break;
      }
      case 'assertVisible':
        lines.push(...emitElementLookup(step, 'visible', bodyIndent, varName));
        lines.push(`${bodyIndent}Assertions.assertTrue(${varName}.isDisplayed());`);
        break;
      case 'assertText':
        lines.push(...emitElementLookup(step, 'visible', bodyIndent, varName));
        lines.push(
          `${bodyIndent}Assertions.assertEquals(${quoteJavaString(step.value ?? '')}, ${varName}.getText().trim());`
        );
        break;
      case 'assertValue':
        lines.push(...emitElementLookup(step, 'visible', bodyIndent, varName));
        lines.push(
          `${bodyIndent}Assertions.assertEquals(${resolveValueExpr(step)}, ${varName}.getAttribute("value"));`
        );
        break;
    }

    if (hasFrames) {
      lines.push(`${baseIndent}} finally {`);
      lines.push(`${bodyIndent}driver.switchTo().defaultContent();`);
      lines.push(`${baseIndent}}`);
    }
  });

  lines.push('    } finally {');
  lines.push('      driver.quit();');
  lines.push('    }');
  lines.push('  }');
  lines.push('}');
  lines.push('');

  return lines.join('\n');
};
