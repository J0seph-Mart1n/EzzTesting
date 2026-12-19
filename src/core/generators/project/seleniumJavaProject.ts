import type { GeneratorOptions, RecordedStep } from '../../types/ir';
import { quoteJavaString } from '../../../utils/stringEscape';
import {
  buildSemanticProjectModel,
  type GeneratedProjectBundle,
  type GeneratedProjectFile,
  type LocatorSymbol,
  type PageModel,
  type SemanticStep,
} from './semanticModel';

const JAVA_PKG = 'com.ezztesting';
const JAVA_BASE = 'src/test/java/com/ezztesting';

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

function buildElementLocatorRecord(): GeneratedProjectFile {
  const content = [
    `package ${JAVA_PKG}.locators;`,
    '',
    'import java.util.List;',
    'import org.openqa.selenium.By;',
    '',
    'public record ElementLocator(',
    '    By by,',
    '    List<String> frameXPaths,',
    '    boolean inShadowDom,',
    '    List<String> shadowHops',
    ') {}',
    '',
  ].join('\n');

  return {
    path: `${JAVA_BASE}/locators/ElementLocator.java`,
    content,
    layer: 'locators',
    language: 'java',
    description: 'Layer 3 immutable locator descriptor with iframe & Shadow DOM metadata',
  };
}

function buildLocatorsFile(page: PageModel): GeneratedProjectFile {
  const lines: string[] = [
    `package ${JAVA_PKG}.locators;`,
    '',
    'import java.util.List;',
    'import org.openqa.selenium.By;',
    '',
    `/** Layer 3 — Locator repository for ${page.humanName}. */`,
    `public final class ${page.pascalName}Locators {`,
    `  private ${page.pascalName}Locators() {}`,
    '',
  ];

  for (const symbol of page.locators) {
    const loc = symbol.locators;
    if (loc.inShadowDom) {
      lines.push(
        `  // Shadow DOM warning: ${loc.shadowWarning ?? 'Traversing Shadow Root via CSS selectors.'}`
      );
    }

    const useCss = loc.inShadowDom || symbol.preferredStrategy === 'css';
    const byExpr = useCss
      ? `By.cssSelector(${quoteJavaString(loc.css)})`
      : `By.xpath(${quoteJavaString(loc.xpath)})`;
    const framesExpr =
      loc.frameXPaths.length > 0
        ? `List.of(${loc.frameXPaths.map((xp) => quoteJavaString(xp)).join(', ')})`
        : 'List.of()';
    const hops = loc.inShadowDom
      ? loc.css
          .split(' >> ')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const hopsExpr =
      hops.length > 0
        ? `List.of(${hops.map((h) => quoteJavaString(h)).join(', ')})`
        : 'List.of()';

    lines.push(
      `  public static final ElementLocator ${symbol.constName} = new ElementLocator(${byExpr}, ${framesExpr}, ${loc.inShadowDom ? 'true' : 'false'}, ${hopsExpr});`
    );
  }

  lines.push('}');
  lines.push('');

  return {
    path: `${JAVA_BASE}/locators/${page.pascalName}Locators.java`,
    content: lines.join('\n'),
    layer: 'locators',
    language: 'java',
    description: `Layer 3 By.xpath / By.cssSelector constants for ${page.humanName}`,
  };
}

function buildBasePageFile(): GeneratedProjectFile {
  const content = [
    `package ${JAVA_PKG}.pages;`,
    '',
    `import ${JAVA_PKG}.config.TestConfig;`,
    `import ${JAVA_PKG}.locators.ElementLocator;`,
    'import java.io.IOException;',
    'import java.io.UncheckedIOException;',
    'import java.nio.file.Files;',
    'import java.nio.file.Path;',
    'import java.nio.file.StandardCopyOption;',
    'import java.time.Duration;',
    'import java.util.ArrayList;',
    'import java.util.List;',
    'import org.junit.jupiter.api.Assertions;',
    'import org.openqa.selenium.By;',
    'import org.openqa.selenium.JavascriptExecutor;',
    'import org.openqa.selenium.OutputType;',
    'import org.openqa.selenium.TakesScreenshot;',
    'import org.openqa.selenium.WebDriver;',
    'import org.openqa.selenium.WebElement;',
    'import org.openqa.selenium.WindowType;',
    'import org.openqa.selenium.interactions.Actions;',
    'import org.openqa.selenium.support.ui.ExpectedConditions;',
    'import org.openqa.selenium.support.ui.Select;',
    'import org.openqa.selenium.support.ui.WebDriverWait;',
    '',
    '/** Layer 2a — Base Page Object with WebDriverWait, iframe switching & getShadowRoot() traversal. */',
    'public abstract class BasePage {',
    '  protected final WebDriver driver;',
    '  protected final WebDriverWait wait;',
    '',
    '  protected BasePage(WebDriver driver) {',
    '    this.driver = driver;',
    '    this.wait = new WebDriverWait(driver, Duration.ofSeconds(TestConfig.EXPLICIT_WAIT_SECONDS));',
    '  }',
    '',
    '  public void navigate(String url) {',
    '    driver.get(url);',
    '  }',
    '',
    '  public void goBack() {',
    '    driver.navigate().back();',
    '  }',
    '',
    '  public void goForward() {',
    '    driver.navigate().forward();',
    '  }',
    '',
    '  public void reload() {',
    '    driver.navigate().refresh();',
    '  }',
    '',
    '  public void scrollTo(int x, int y) {',
    '    ((JavascriptExecutor) driver).executeScript("window.scrollTo(arguments[0], arguments[1]);", x, y);',
    '  }',
    '',
    '  public void captureScreenshot(String filename) {',
    '    try {',
    '      Files.createDirectories(Path.of("screenshots"));',
    '      Files.copy(',
    '          ((TakesScreenshot) driver).getScreenshotAs(OutputType.FILE).toPath(),',
    '          Path.of("screenshots", filename),',
    '          StandardCopyOption.REPLACE_EXISTING',
    '      );',
    '    } catch (IOException e) {',
    '      throw new UncheckedIOException("Failed to save screenshot: " + filename, e);',
    '    }',
    '  }',
    '',
    '  public void openNewTab(String url) {',
    '    driver.switchTo().newWindow(WindowType.TAB);',
    '    driver.get(url);',
    '  }',
    '',
    '  public void switchWindow(int index) {',
    '    wait.until(d -> d.getWindowHandles().size() > index);',
    '    driver.switchTo().window(new ArrayList<>(driver.getWindowHandles()).get(index));',
    '  }',
    '',
    '  public void closeWindow() {',
    '    driver.close();',
    '    if (!driver.getWindowHandles().isEmpty()) {',
    '      List<String> handles = new ArrayList<>(driver.getWindowHandles());',
    '      driver.switchTo().window(handles.get(handles.size() - 1));',
    '    }',
    '  }',
    '',
    '  private void withFrames(List<String> frameXPaths, Runnable action) {',
    '    if (frameXPaths.isEmpty()) {',
    '      action.run();',
    '      return;',
    '    }',
    '    try {',
    '      for (String frameXPath : frameXPaths) {',
    '        wait.until(ExpectedConditions.frameToBeAvailableAndSwitchToIt(By.xpath(frameXPath)));',
    '      }',
    '      action.run();',
    '    } finally {',
    '      driver.switchTo().defaultContent();',
    '    }',
    '  }',
    '',
    '  private WebElement findElement(ElementLocator loc, boolean clickable) {',
    '    if (loc.inShadowDom() && loc.shadowHops().size() >= 2) {',
    '      WebElement current = wait.until(',
    '          ExpectedConditions.presenceOfElementLocated(By.cssSelector(loc.shadowHops().get(0)))',
    '      );',
    '      for (int i = 1; i < loc.shadowHops().size(); i++) {',
    '        current = current.getShadowRoot().findElement(By.cssSelector(loc.shadowHops().get(i)));',
    '      }',
    '      return current;',
    '    }',
    '    return clickable',
    '        ? wait.until(ExpectedConditions.elementToBeClickable(loc.by()))',
    '        : wait.until(ExpectedConditions.visibilityOfElementLocated(loc.by()));',
    '  }',
    '',
    '  protected void click(ElementLocator loc) {',
    '    withFrames(loc.frameXPaths(), () -> findElement(loc, true).click());',
    '  }',
    '',
    '  protected void doubleClick(ElementLocator loc) {',
    '    withFrames(loc.frameXPaths(), () -> new Actions(driver).doubleClick(findElement(loc, true)).perform());',
    '  }',
    '',
    '  protected void fill(ElementLocator loc, String text) {',
    '    withFrames(loc.frameXPaths(), () -> {',
    '      WebElement el = findElement(loc, false);',
    '      el.clear();',
    '      el.sendKeys(text);',
    '    });',
    '  }',
    '',
    '  protected void selectByValue(ElementLocator loc, String value) {',
    '    withFrames(loc.frameXPaths(), () -> new Select(findElement(loc, false)).selectByValue(value));',
    '  }',
    '',
    '  protected void setChecked(ElementLocator loc, boolean checked) {',
    '    withFrames(loc.frameXPaths(), () -> {',
    '      WebElement el = findElement(loc, true);',
    '      if (el.isSelected() != checked) {',
    '        el.click();',
    '      }',
    '    });',
    '  }',
    '',
    '  protected void pressKey(ElementLocator loc, CharSequence key) {',
    '    withFrames(loc.frameXPaths(), () -> findElement(loc, false).sendKeys(key));',
    '  }',
    '',
    '  protected void assertVisible(ElementLocator loc) {',
    '    withFrames(loc.frameXPaths(), () -> Assertions.assertTrue(findElement(loc, false).isDisplayed()));',
    '  }',
    '',
    '  protected void assertText(ElementLocator loc, String expected) {',
    '    withFrames(loc.frameXPaths(), () -> Assertions.assertEquals(expected, findElement(loc, false).getText().trim()));',
    '  }',
    '',
    '  protected void assertValue(ElementLocator loc, String expected) {',
    '    withFrames(loc.frameXPaths(), () -> Assertions.assertEquals(expected, findElement(loc, false).getAttribute("value")));',
    '  }',
    '}',
    '',
  ].join('\n');

  return {
    path: `${JAVA_BASE}/pages/BasePage.java`,
    content,
    layer: 'actions',
    language: 'java',
    description: 'Layer 2a BasePage with WebDriverWait, iframes, and getShadowRoot()',
  };
}

function buildPageObjectFile(page: PageModel): GeneratedProjectFile {
  const hasPress = page.steps.some((s) => s.step.type === 'press');
  const lines: string[] = [
    `package ${JAVA_PKG}.pages;`,
    '',
    `import ${JAVA_PKG}.config.TestConfig;`,
    `import ${JAVA_PKG}.locators.${page.pascalName}Locators;`,
    ...(hasPress ? ['import org.openqa.selenium.Keys;'] : []),
    'import org.openqa.selenium.WebDriver;',
    '',
    `/** Layer 2a — Atomic Page Object actions for ${page.humanName}. */`,
    `public class ${page.pascalName} extends BasePage {`,
    `  public ${page.pascalName}(WebDriver driver) {`,
    '    super(driver);',
    '  }',
    '',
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

    const symbol: LocatorSymbol | undefined = item.locator;
    const locRef = symbol ? `${page.pascalName}Locators.${symbol.constName}` : 'null';
    const takesValue =
      !item.step.isSensitive &&
      (item.step.type === 'fill' ||
        item.step.type === 'select' ||
        item.step.type === 'assertText' ||
        item.step.type === 'assertValue');

    lines.push(
      `  public void ${item.actionCamel}(${takesValue ? 'String value' : ''}) {`
    );

    switch (item.step.type) {
      case 'click':
        lines.push(`    click(${locRef});`);
        break;
      case 'dblclick':
        lines.push(`    doubleClick(${locRef});`);
        break;
      case 'fill':
        lines.push(
          `    fill(${locRef}, ${item.step.isSensitive ? 'TestConfig.getTestPassword()' : 'value'});`
        );
        break;
      case 'select':
        lines.push(`    selectByValue(${locRef}, value);`);
        break;
      case 'check':
        lines.push(`    setChecked(${locRef}, true);`);
        break;
      case 'uncheck':
        lines.push(`    setChecked(${locRef}, false);`);
        break;
      case 'press': {
        const keyExpr =
          SELENIUM_JAVA_KEYS[item.step.key ?? 'Enter'] ??
          quoteJavaString(item.step.key ?? 'Enter');
        lines.push(`    pressKey(${locRef}, ${keyExpr});`);
        break;
      }
      case 'assertVisible':
        lines.push(`    assertVisible(${locRef});`);
        break;
      case 'assertText':
        lines.push(`    assertText(${locRef}, value);`);
        break;
      case 'assertValue':
        lines.push(
          `    assertValue(${locRef}, ${item.step.isSensitive ? 'TestConfig.getTestPassword()' : 'value'});`
        );
        break;
    }

    lines.push('  }');
    lines.push('');
  }

  lines.push('}');
  lines.push('');

  return {
    path: `${JAVA_BASE}/pages/${page.pascalName}.java`,
    content: lines.join('\n'),
    layer: 'actions',
    language: 'java',
    description: `Layer 2a Page Object actions for ${page.humanName}`,
  };
}

function buildWorkflowFile(
  pages: PageModel[],
  steps: SemanticStep[],
  flowPascal: string
): GeneratedProjectFile {
  const lines: string[] = [
    `package ${JAVA_PKG}.workflows;`,
    '',
    ...pages.map((p) => `import ${JAVA_PKG}.pages.${p.pascalName};`),
    'import org.openqa.selenium.WebDriver;',
    '',
    `/** Layer 2b — Business workflow orchestrating Page Objects for ${flowPascal}. */`,
    `public class ${flowPascal}Workflow {`,
    ...pages.map((p) => `  private final ${p.pascalName} ${p.slug};`),
    '',
    `  public ${flowPascal}Workflow(WebDriver driver) {`,
    ...pages.map((p) => `    this.${p.slug} = new ${p.pascalName}(driver);`),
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
    lines.push(`  public void ${item.workflowCamel}() {`);

    if (item.step.type === 'navigate') {
      lines.push(
        `    ${item.pageSlug}.navigate(${quoteJavaString(item.step.url ?? 'about:blank')});`
      );
    } else if (item.step.type === 'goBack') {
      lines.push(`    ${item.pageSlug}.goBack();`);
    } else if (item.step.type === 'goForward') {
      lines.push(`    ${item.pageSlug}.goForward();`);
    } else if (item.step.type === 'reload') {
      lines.push(`    ${item.pageSlug}.reload();`);
    } else if (item.step.type === 'scroll') {
      const x = Math.round(item.step.scrollX ?? 0);
      const y = Math.round(item.step.scrollY ?? 0);
      lines.push(`    ${item.pageSlug}.scrollTo(${x}, ${y});`);
    } else if (item.step.type === 'screenshot') {
      const filename = item.step.value?.trim() || 'screenshot.png';
      lines.push(`    ${item.pageSlug}.captureScreenshot(${quoteJavaString(filename)});`);
    } else if (item.step.type === 'openNewTab') {
      lines.push(
        `    ${item.pageSlug}.openNewTab(${quoteJavaString(item.step.url ?? 'about:blank')});`
      );
    } else if (item.step.type === 'switchWindow') {
      const idx = Math.max(0, Math.round(item.step.windowIndex ?? 0));
      lines.push(`    ${item.pageSlug}.switchWindow(${idx});`);
    } else if (item.step.type === 'closeWindow') {
      lines.push(`    ${item.pageSlug}.closeWindow();`);
    } else {
      const passesValue =
        !item.step.isSensitive &&
        (item.step.type === 'fill' ||
          item.step.type === 'select' ||
          item.step.type === 'assertText' ||
          item.step.type === 'assertValue');
      const arg = passesValue ? quoteJavaString(item.step.value ?? '') : '';
      lines.push(`    ${item.pageSlug}.${item.actionCamel}(${arg});`);
    }

    lines.push('  }');
    lines.push('');
  }

  if (seenSentences.size === 0) {
    const firstPage = pages[0]?.slug ?? 'home_page';
    lines.push('  public void openDefaultApplication() {');
    lines.push(`    ${firstPage}.navigate("about:blank");`);
    lines.push('  }');
    lines.push('');
  }

  lines.push('}');
  lines.push('');

  return {
    path: `${JAVA_BASE}/workflows/${flowPascal}Workflow.java`,
    content: lines.join('\n'),
    layer: 'workflow',
    language: 'java',
    description: 'Layer 2b business workflow orchestrating Java Page Objects',
  };
}

function buildStepsFile(
  flowPascal: string,
  steps: SemanticStep[]
): GeneratedProjectFile {
  const lines: string[] = [
    `package ${JAVA_PKG}.steps;`,
    '',
    `import ${JAVA_PKG}.workflows.${flowPascal}Workflow;`,
    'import io.cucumber.java.en.Given;',
    'import io.cucumber.java.en.Then;',
    'import io.cucumber.java.en.When;',
    '',
    `public class ${flowPascal}Steps {`,
    `  private ${flowPascal}Workflow workflow() {`,
    `    return new ${flowPascal}Workflow(Hooks.getDriver());`,
    '  }',
    '',
  ];

  const seenSentences = new Set<string>();
  let activeAnnotation: 'Given' | 'When' | 'Then' = 'Given';

  if (steps.length === 0) {
    lines.push('  @Given("the user opens the target application")');
    lines.push('  public void openDefaultApplication() {');
    lines.push('    workflow().openDefaultApplication();');
    lines.push('  }');
    lines.push('');
  } else {
    for (const item of steps) {
      if (item.gherkinKeyword === 'Given') activeAnnotation = 'Given';
      else if (item.gherkinKeyword === 'When') activeAnnotation = 'When';
      else if (item.gherkinKeyword === 'Then') activeAnnotation = 'Then';

      if (seenSentences.has(item.gherkinSentence)) {
        continue;
      }
      seenSentences.add(item.gherkinSentence);

      lines.push(`  @${activeAnnotation}(${quoteJavaString(item.gherkinSentence)})`);
      lines.push(`  public void ${item.workflowCamel}() {`);
      lines.push(`    workflow().${item.workflowCamel}();`);
      lines.push('  }');
      lines.push('');
    }
  }

  lines.push('}');
  lines.push('');

  return {
    path: `${JAVA_BASE}/steps/${flowPascal}Steps.java`,
    content: lines.join('\n'),
    layer: 'workflow',
    language: 'java',
    description: 'Cucumber JVM step definitions delegating to Layer 2b workflows',
  };
}

function buildFeatureFile(
  testName: string,
  flowSlug: string,
  steps: SemanticStep[]
): GeneratedProjectFile {
  const lines: string[] = [
    `Feature: ${testName}`,
    '  Automated Selenium Java BDD acceptance flow generated by EzzTesting Recorder.',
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
    path: `src/test/resources/features/${flowSlug}.feature`,
    content: lines.join('\n'),
    layer: 'gherkin',
    language: 'gherkin',
    description: 'Layer 1 pure Gherkin BDD Feature & Scenario specification',
  };
}

export function generateSeleniumJavaProject(
  steps: readonly RecordedStep[],
  options: GeneratorOptions
): GeneratedProjectBundle {
  const model = buildSemanticProjectModel(steps, options.testName);
  const rootDir = `${model.flowSlug}-selenium-java`;

  const testConfigJava = [
    `package ${JAVA_PKG}.config;`,
    '',
    'public final class TestConfig {',
    '  private TestConfig() {}',
    '',
    `  public static final String BASE_URL = System.getenv().getOrDefault("BASE_URL", ${quoteJavaString(model.baseUrl)});`,
    '  public static final long EXPLICIT_WAIT_SECONDS = 15L;',
    '',
    '  public static String getTestPassword() {',
    '    String value = System.getenv("TEST_PASSWORD");',
    '    return value != null ? value : "";',
    '  }',
    '}',
    '',
  ].join('\n');

  const hooksJava = [
    `package ${JAVA_PKG}.steps;`,
    '',
    'import io.cucumber.java.After;',
    'import io.cucumber.java.Before;',
    'import org.openqa.selenium.WebDriver;',
    'import org.openqa.selenium.chrome.ChromeDriver;',
    '',
    'public class Hooks {',
    '  private static final ThreadLocal<WebDriver> DRIVER = new ThreadLocal<>();',
    '',
    '  @Before',
    '  public void setUp() {',
    '    WebDriver driver = new ChromeDriver();',
    '    driver.manage().window().maximize();',
    '    DRIVER.set(driver);',
    '  }',
    '',
    '  @After',
    '  public void tearDown() {',
    '    WebDriver driver = DRIVER.get();',
    '    if (driver != null) {',
    '      driver.quit();',
    '      DRIVER.remove();',
    '    }',
    '  }',
    '',
    '  public static WebDriver getDriver() {',
    '    return DRIVER.get();',
    '  }',
    '}',
    '',
  ].join('\n');

  const runnerJava = [
    `package ${JAVA_PKG}.runners;`,
    '',
    'import static io.cucumber.junit.platform.engine.Constants.GLUE_PROPERTY_NAME;',
    'import org.junit.platform.suite.api.ConfigurationParameter;',
    'import org.junit.platform.suite.api.IncludeEngines;',
    'import org.junit.platform.suite.api.SelectClasspathResource;',
    'import org.junit.platform.suite.api.Suite;',
    '',
    '@Suite',
    '@IncludeEngines("cucumber")',
    '@SelectClasspathResource("features")',
    `@ConfigurationParameter(key = GLUE_PROPERTY_NAME, value = "${JAVA_PKG}.steps")`,
    'public class RunCucumberTest {}',
    '',
  ].join('\n');

  const pomXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<project xmlns="http://maven.apache.org/POM/4.0.0"',
    '         xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
    '         xsi:schemaLocation="http://maven.apache.org/POM/4.0.0 http://maven.apache.org/xsd/maven-4.0.0.xsd">',
    '  <modelVersion>4.0.0</modelVersion>',
    '  <groupId>com.ezztesting</groupId>',
    `  <artifactId>${rootDir}</artifactId>`,
    '  <version>1.0.0</version>',
    '  <properties>',
    '    <maven.compiler.source>17</maven.compiler.source>',
    '    <maven.compiler.target>17</maven.compiler.target>',
    '    <project.build.sourceEncoding>UTF-8</project.build.sourceEncoding>',
    '  </properties>',
    '  <dependencies>',
    '    <dependency>',
    '      <groupId>org.seleniumhq.selenium</groupId>',
    '      <artifactId>selenium-java</artifactId>',
    '      <version>4.25.0</version>',
    '    </dependency>',
    '    <dependency>',
    '      <groupId>io.cucumber</groupId>',
    '      <artifactId>cucumber-java</artifactId>',
    '      <version>7.20.1</version>',
    '      <scope>test</scope>',
    '    </dependency>',
    '    <dependency>',
    '      <groupId>io.cucumber</groupId>',
    '      <artifactId>cucumber-junit-platform-engine</artifactId>',
    '      <version>7.20.1</version>',
    '      <scope>test</scope>',
    '    </dependency>',
    '    <dependency>',
    '      <groupId>org.junit.platform</groupId>',
    '      <artifactId>junit-platform-suite</artifactId>',
    '      <version>1.11.3</version>',
    '      <scope>test</scope>',
    '    </dependency>',
    '    <dependency>',
    '      <groupId>org.junit.jupiter</groupId>',
    '      <artifactId>junit-jupiter-api</artifactId>',
    '      <version>5.11.3</version>',
    '      <scope>test</scope>',
    '    </dependency>',
    '  </dependencies>',
    '  <build>',
    '    <plugins>',
    '      <plugin>',
    '        <groupId>org.apache.maven.plugins</groupId>',
    '        <artifactId>maven-surefire-plugin</artifactId>',
    '        <version>3.5.1</version>',
    '      </plugin>',
    '    </plugins>',
    '  </build>',
    '</project>',
    '',
  ].join('\n');

  const envExample = [
    `BASE_URL=${model.baseUrl}`,
    'TEST_PASSWORD=replace_with_test_password',
    '',
  ].join('\n');

  const readmeContent = [
    `# ${model.testName} (Selenium Java — Cucumber JVM + JUnit 5 3-Layer Architecture)`,
    '',
    '- **Layer 1 (Gherkin):** `src/test/resources/features/*.feature`',
    `- **Layer 2b (Workflows & Cucumber Steps):** \`${JAVA_BASE}/workflows/\` & \`${JAVA_BASE}/steps/\``,
    `- **Layer 2a (Page Objects):** \`${JAVA_BASE}/pages/\` (\`WebDriverWait\`, iframes, \`getShadowRoot()\`)`,
    `- **Layer 3 (Locators & Config):** \`${JAVA_BASE}/locators/\` & \`${JAVA_BASE}/config/TestConfig.java\``,
    '',
    '## Quick Start',
    '',
    '```bash',
    `${model.hasSensitive ? 'TEST_PASSWORD="your-password" ' : ''}mvn test`,
    '```',
    '',
  ].join('\n');

  const files: GeneratedProjectFile[] = [
    buildFeatureFile(model.testName, model.flowSlug, model.steps),
    buildStepsFile(model.flowPascal, model.steps),
    buildWorkflowFile(model.pages, model.steps, model.flowPascal),
    ...model.pages.map((p) => buildPageObjectFile(p)),
    buildBasePageFile(),
    ...model.pages.map((p) => buildLocatorsFile(p)),
    buildElementLocatorRecord(),
    {
      path: `${JAVA_BASE}/steps/Hooks.java`,
      content: hooksJava,
      layer: 'config',
      language: 'java',
      description: 'Cucumber @Before/@After WebDriver lifecycle hooks',
    },
    {
      path: `${JAVA_BASE}/runners/RunCucumberTest.java`,
      content: runnerJava,
      layer: 'config',
      language: 'java',
      description: 'JUnit 5 Cucumber Suite runner',
    },
    {
      path: `${JAVA_BASE}/config/TestConfig.java`,
      content: testConfigJava,
      layer: 'config',
      language: 'java',
      description: 'Wait timeout, Base URL, and TEST_PASSWORD accessor',
    },
    {
      path: 'pom.xml',
      content: pomXml,
      layer: 'config',
      language: 'xml',
      description: 'Maven configuration with Selenium 4, Cucumber JVM & JUnit 5',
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
      description: 'Project structure overview and Maven run instructions',
    },
  ];

  return {
    rootDir,
    framework: 'selenium-java',
    files,
  };
}
