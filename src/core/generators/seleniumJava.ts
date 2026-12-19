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
  const hasScroll = steps.some((s) => s.type === 'scroll');
  const hasScreenshot = steps.some((s) => s.type === 'screenshot');
  const hasNewTab = steps.some((s) => s.type === 'openNewTab');
  const hasWindow = steps.some((s) => s.type === 'switchWindow' || s.type === 'closeWindow');
  const hasAssert = steps.some(
    (s) => s.type === 'assertVisible' || s.type === 'assertText' || s.type === 'assertValue'
  );

  const lines: string[] = [
    ...(hasScreenshot
      ? [
          'import java.io.IOException;',
          'import java.nio.file.Files;',
          'import java.nio.file.Path;',
          'import java.nio.file.StandardCopyOption;',
        ]
      : []),
    'import java.time.Duration;',
    ...(hasWindow ? ['import java.util.ArrayList;', 'import java.util.List;'] : []),
    ...(hasAssert ? ['import org.junit.jupiter.api.Assertions;'] : []),
    'import org.junit.jupiter.api.Test;',
    'import org.openqa.selenium.By;',
    ...(hasScroll ? ['import org.openqa.selenium.JavascriptExecutor;'] : []),
    ...(hasPress ? ['import org.openqa.selenium.Keys;'] : []),
    ...(hasScreenshot
      ? ['import org.openqa.selenium.OutputType;', 'import org.openqa.selenium.TakesScreenshot;']
      : []),
    'import org.openqa.selenium.WebDriver;',
    'import org.openqa.selenium.WebElement;',
    ...(hasNewTab ? ['import org.openqa.selenium.WindowType;'] : []),
    'import org.openqa.selenium.chrome.ChromeDriver;',
    ...(hasDblClick ? ['import org.openqa.selenium.interactions.Actions;'] : []),
    'import org.openqa.selenium.support.ui.ExpectedConditions;',
    ...(hasSelect ? ['import org.openqa.selenium.support.ui.Select;'] : []),
    'import org.openqa.selenium.support.ui.WebDriverWait;',
    '',
    `public class ${className} {`,
    '',
    '  @Test',
    `  public void runRecordedFlow()${hasScreenshot ? ' throws IOException' : ''} {`,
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
      case 'goBack':
        lines.push(`${bodyIndent}driver.navigate().back();`);
        break;
      case 'goForward':
        lines.push(`${bodyIndent}driver.navigate().forward();`);
        break;
      case 'reload':
        lines.push(`${bodyIndent}driver.navigate().refresh();`);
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
      case 'scroll': {
        const x = Math.round(step.scrollX ?? 0);
        const y = Math.round(step.scrollY ?? 0);
        lines.push(
          `${bodyIndent}((JavascriptExecutor) driver).executeScript("window.scrollTo(arguments[0], arguments[1]);", ${x}, ${y});`
        );
        break;
      }
      case 'screenshot': {
        const filename = step.value?.trim() || 'screenshot.png';
        lines.push(`${bodyIndent}Files.createDirectories(Path.of("screenshots"));`);
        lines.push(
          `${bodyIndent}Files.copy(((TakesScreenshot) driver).getScreenshotAs(OutputType.FILE).toPath(), Path.of(${quoteJavaString(`screenshots/${filename}`)}), StandardCopyOption.REPLACE_EXISTING);`
        );
        break;
      }
      case 'openNewTab':
        lines.push(`${bodyIndent}driver.switchTo().newWindow(WindowType.TAB);`);
        lines.push(`${bodyIndent}driver.get(${quoteJavaString(step.url ?? 'about:blank')});`);
        break;
      case 'switchWindow': {
        const idx = Math.max(0, Math.round(step.windowIndex ?? 0));
        lines.push(`${bodyIndent}wait.until(d -> d.getWindowHandles().size() > ${idx});`);
        lines.push(
          `${bodyIndent}driver.switchTo().window(new ArrayList<>(driver.getWindowHandles()).get(${idx}));`
        );
        break;
      }
      case 'closeWindow':
        lines.push(`${bodyIndent}driver.close();`);
        lines.push(`${bodyIndent}if (!driver.getWindowHandles().isEmpty()) {`);
        lines.push(`${bodyIndent}  List<String> handles = new ArrayList<>(driver.getWindowHandles());`);
        lines.push(`${bodyIndent}  driver.switchTo().window(handles.get(handles.size() - 1));`);
        lines.push(`${bodyIndent}}`);
        break;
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
