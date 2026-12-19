import { describe, it, expect } from 'vitest';
import type { RecordedStep, TargetFramework } from '../src/core/types/ir';
import { FRAMEWORK_LIST, generateCode } from '../src/core/generators';

const CANARY_SECRET = 'SuperSecretPassword!99';

const CANONICAL_IR: readonly RecordedStep[] = [
  {
    id: 'step-1',
    timestamp: 1000,
    type: 'navigate',
    url: 'https://app.example.com/login',
  },
  {
    id: 'step-2',
    timestamp: 1100,
    type: 'fill',
    value: 'qa.engineer@example.com',
    locators: {
      xpath: "//input[@data-testid='email']",
      css: 'input[data-testid="email"]',
      aria: 'role=textbox[name="Email"]',
      inShadowDom: false,
      frameXPaths: [],
    },
  },
  {
    id: 'step-3',
    timestamp: 1200,
    type: 'fill',
    value: CANARY_SECRET,
    isSensitive: true,
    locators: {
      xpath: "//input[@name='password']",
      css: 'input[name="password"]',
      aria: 'role=textbox[name="Password"]',
      inShadowDom: false,
      frameXPaths: [],
    },
  },
  {
    id: 'step-4',
    timestamp: 1300,
    type: 'select',
    value: 'enterprise',
    locators: {
      xpath: "//select[@id='plan-tier']",
      css: '#plan-tier',
      aria: 'role=combobox[name="Plan Tier"]',
      inShadowDom: false,
      frameXPaths: [],
    },
  },
  {
    id: 'step-5',
    timestamp: 1400,
    type: 'check',
    locators: {
      xpath: "//input[@id='remember-me']",
      css: '#remember-me',
      aria: 'role=checkbox[name="Remember me"]',
      inShadowDom: false,
      frameXPaths: [],
    },
  },
  {
    id: 'step-6',
    timestamp: 1500,
    type: 'uncheck',
    locators: {
      xpath: "//input[@id='marketing-opt-in']",
      css: '#marketing-opt-in',
      aria: 'role=checkbox[name="Marketing emails"]',
      inShadowDom: false,
      frameXPaths: [],
    },
  },
  {
    id: 'step-7',
    timestamp: 1600,
    type: 'click',
    locators: {
      xpath: `//button[normalize-space()=concat('Sign "In" ', "'", 'Now', "'")]`,
      css: 'button.submit-btn',
      aria: 'role=button[name="Sign In"]',
      inShadowDom: false,
      frameXPaths: [],
    },
  },
  {
    id: 'step-8',
    timestamp: 1700,
    type: 'dblclick',
    locators: {
      xpath: "//td[@data-testid='order-row-1']",
      css: 'td[data-testid="order-row-1"]',
      inShadowDom: false,
      frameXPaths: [],
    },
  },
  {
    id: 'step-9',
    timestamp: 1800,
    type: 'press',
    key: 'Enter',
    locators: {
      xpath: "//input[@placeholder='Search orders']",
      css: 'input[placeholder="Search orders"]',
      inShadowDom: false,
      frameXPaths: [],
    },
  },
  {
    id: 'step-10',
    timestamp: 1900,
    type: 'fill',
    value: '4242',
    locators: {
      xpath: "//input[@data-testid='card-last4']",
      css: 'input[data-testid="card-last4"]',
      inShadowDom: false,
      frameXPaths: ["//iframe[@id='outer-checkout']", "//iframe[@data-testid='payment-frame']"],
    },
  },
  {
    id: 'step-11',
    timestamp: 2000,
    type: 'click',
    locators: {
      xpath: "//button[@data-testid='shadow-confirm']",
      css: 'checkout-widget[data-testid="host"] >> button[data-testid="shadow-confirm"]',
      aria: 'role=button[name="Confirm"]',
      inShadowDom: true,
      shadowWarning:
        'Element is inside a Shadow DOM. Standard XPath cannot pierce Shadow Roots; using CSS selector fallback.',
      frameXPaths: [],
    },
  },
  {
    id: 'step-12',
    timestamp: 2100,
    type: 'assertVisible',
    locators: {
      xpath: "//div[@data-testid='receipt-banner']",
      css: 'div[data-testid="receipt-banner"]',
      inShadowDom: false,
      frameXPaths: [],
    },
  },
  {
    id: 'step-13',
    timestamp: 2200,
    type: 'assertText',
    value: 'Welcome back, "Ada" O\'Connor!',
    locators: {
      xpath: "//h1[@id='greeting']",
      css: '#greeting',
      inShadowDom: false,
      frameXPaths: [],
    },
  },
  {
    id: 'step-14',
    timestamp: 2300,
    type: 'assertValue',
    value: 'qa.engineer@example.com',
    locators: {
      xpath: "//input[@data-testid='email']",
      css: 'input[data-testid="email"]',
      inShadowDom: false,
      frameXPaths: [],
    },
  },
];

describe('Multi-framework code generators', () => {
  it('enforces global security and synchronization invariants across all 6 frameworks', () => {
    for (const fw of FRAMEWORK_LIST) {
      const code = generateCode(fw.id, CANONICAL_IR, { testName: 'Checkout Smoke Flow' });

      // Zero raw password leakage
      expect(code).not.toContain(CANARY_SECRET);

      // Zero hard-coded sleep / waitForTimeout calls
      expect(code).not.toMatch(/waitForTimeout|time\.sleep|Thread\.sleep|\bSleep\s{4}/);

      // Non-empty valid output
      expect(code.length).toBeGreaterThan(200);
    }
  });

  it('generates valid Playwright TypeScript with env password, nested frameLocator, web-first assertions, and Shadow CSS fallback', () => {
    const code = generateCode('playwright-ts', CANONICAL_IR, { testName: 'Checkout Smoke Flow' });

    expect(code).toContain("import { test, expect } from '@playwright/test';");
    expect(code).toContain('await page.goto("https://app.example.com/login");');
    expect(code).toContain("process.env.TEST_PASSWORD ?? ''");
    expect(code).toContain(
      `page.frameLocator("xpath=//iframe[@id='outer-checkout']").frameLocator("xpath=//iframe[@data-testid='payment-frame']").locator("xpath=//input[@data-testid='card-last4']").fill("4242");`
    );
    expect(code).toContain(
      'page.locator("checkout-widget[data-testid=\\"host\\"] >> button[data-testid=\\"shadow-confirm\\"]").click();'
    );
    expect(code).toContain('.selectOption("enterprise")');
    expect(code).toContain('.check();');
    expect(code).toContain('.uncheck();');
    expect(code).toContain('.dblclick();');
    expect(code).toContain('.press("Enter");');
    expect(code).toContain('.toBeVisible();');
    expect(code).toContain('.toHaveText("Welcome back, \\"Ada\\" O\'Connor!");');
    expect(code).toContain('.toHaveValue("qa.engineer@example.com");');
  });

  it('generates valid Playwright Python with os.environ, frame_locator, and expect assertions', () => {
    const code = generateCode('playwright-py', CANONICAL_IR, { testName: 'Checkout Smoke Flow' });

    expect(code).toContain('import os');
    expect(code).toContain('from playwright.sync_api import Page, expect');
    expect(code).toContain('def test_checkout_smoke_flow(page: Page) -> None:');
    expect(code).toContain('os.environ["TEST_PASSWORD"]');
    expect(code).toContain(
      `page.frame_locator("xpath=//iframe[@id='outer-checkout']").frame_locator("xpath=//iframe[@data-testid='payment-frame']")`
    );
    expect(code).toContain('.select_option("enterprise")');
    expect(code).toContain('expect(page.locator("xpath=//div[@data-testid=\'receipt-banner\']")).to_be_visible()');
    expect(code).toContain('.to_have_text(');
    expect(code).toContain('.to_have_value(');
  });

  it('generates valid Selenium Python with WebDriverWait, EC, frame switching, and shadow_root traversal', () => {
    const code = generateCode('selenium-py', CANONICAL_IR, { testName: 'Checkout Smoke Flow' });

    expect(code).toContain('WebDriverWait(driver, 15)');
    expect(code).toContain('EC.element_to_be_clickable');
    expect(code).toContain('EC.visibility_of_element_located');
    expect(code).toContain('os.environ["TEST_PASSWORD"]');
    expect(code).toContain('EC.frame_to_be_available_and_switch_to_it');
    expect(code).toContain('driver.switch_to.default_content()');
    expect(code).toContain('# Shadow DOM warning:');
    expect(code).toContain('.shadow_root.find_element(By.CSS_SELECTOR,');
    expect(code).toContain('ActionChains(driver).double_click(');
    expect(code).toContain('Keys.ENTER');
    expect(code).toContain('Select(');
  });

  it('generates valid Selenium Java with JUnit 5, WebDriverWait, ExpectedConditions, defaultContent, and getShadowRoot', () => {
    const code = generateCode('selenium-java', CANONICAL_IR, { testName: 'Checkout Smoke Flow' });

    expect(code).toContain('public class CheckoutSmokeFlowTest');
    expect(code).toContain('new WebDriverWait(driver, Duration.ofSeconds(15))');
    expect(code).toContain('ExpectedConditions.elementToBeClickable');
    expect(code).toContain('ExpectedConditions.visibilityOfElementLocated');
    expect(code).toContain('System.getenv("TEST_PASSWORD")');
    expect(code).toContain('ExpectedConditions.frameToBeAvailableAndSwitchToIt');
    expect(code).toContain('driver.switchTo().defaultContent();');
    expect(code).toContain('// Shadow DOM warning:');
    expect(code).toContain('.getShadowRoot().findElement(By.cssSelector(');
    expect(code).toContain('Assertions.assertTrue(');
    expect(code).toContain('Assertions.assertEquals(');
  });

  it('generates valid Robot Framework Browser Library with 4-space separators and %{TEST_PASSWORD}', () => {
    const code = generateCode('robot-browser', CANONICAL_IR, { testName: 'Checkout Smoke Flow' });

    expect(code).toContain('Library    Browser');
    expect(code).toContain('    New Browser    chromium    headless=False');
    expect(code).toContain('    New Page    https://app.example.com/login');
    expect(code).toContain('    Fill Text    xpath=//input[@name=\'password\']    %{TEST_PASSWORD}');
    expect(code).toContain('    Select Options By    xpath=//select[@id=\'plan-tier\']    value    enterprise');
    expect(code).toContain('    Wait For Elements State    xpath=//div[@data-testid=\'receipt-banner\']    visible');
    expect(code).toContain('>>>');
  });

  it('generates valid Robot Framework SeleniumLibrary with explicit waits and Select/Unselect Frame', () => {
    const code = generateCode('robot-selenium', CANONICAL_IR, { testName: 'Checkout Smoke Flow' });

    expect(code).toContain('Library    SeleniumLibrary');
    expect(code).toContain('    Open Browser    https://app.example.com/login    chrome');
    expect(code).toContain('    Wait Until Element Is Visible    xpath://input[@data-testid=\'email\']    15s');
    expect(code).toContain('    Input Password    xpath://input[@name=\'password\']    %{TEST_PASSWORD}');
    expect(code).toContain('    Select Frame    xpath://iframe[@id=\'outer-checkout\']');
    expect(code).toContain('    Unselect Frame');
    expect(code).toContain('    Element Should Be Visible    xpath://div[@data-testid=\'receipt-banner\']');
    expect(code).toContain('    # Shadow DOM warning:');
  });

  it('respects preferredStrategy override (css / aria) cleanly', () => {
    const stepWithAria: RecordedStep[] = [
      {
        id: 'override-1',
        timestamp: 100,
        type: 'click',
        preferredStrategy: 'aria',
        locators: {
          xpath: "//button[@data-testid='go']",
          css: 'button[data-testid="go"]',
          aria: 'role=button[name="Go"]',
          inShadowDom: false,
          frameXPaths: [],
        },
      },
      {
        id: 'override-2',
        timestamp: 200,
        type: 'click',
        preferredStrategy: 'css',
        locators: {
          xpath: "//button[@data-testid='next']",
          css: 'button[data-testid="next"]',
          inShadowDom: false,
          frameXPaths: [],
        },
      },
    ];

    const pwTs = generateCode('playwright-ts', stepWithAria, { testName: 'Override Test' });
    expect(pwTs).toContain('page.locator("role=button[name=\\"Go\\"]").click();');
    expect(pwTs).toContain('page.locator("css=button[data-testid=\\"next\\"]").click();');

    const selPy = generateCode('selenium-py', stepWithAria, { testName: 'Override Test' });
    expect(selPy).toContain('(By.CSS_SELECTOR, "button[data-testid=\\"next\\"]")');

    const frameworks: TargetFramework[] = [
      'playwright-ts',
      'playwright-py',
      'selenium-py',
      'selenium-java',
      'robot-browser',
      'robot-selenium',
    ];
    for (const fw of frameworks) {
      expect(() => generateCode(fw, [], { testName: 'Empty' })).not.toThrow();
    }
  });

  it('generates scroll, screenshot, switchWindow, and closeWindow across all 6 frameworks with zero sleeps', () => {
    const multiWindowFlow: RecordedStep[] = [
      { id: 'mw-1', timestamp: 100, type: 'navigate', url: 'https://app.example.com' },
      { id: 'mw-2', timestamp: 200, type: 'scroll', scrollX: 0, scrollY: 720 },
      { id: 'mw-3', timestamp: 300, type: 'screenshot', value: 'after_scroll.png' },
      {
        id: 'mw-4',
        timestamp: 400,
        type: 'click',
        locators: {
          xpath: "//a[normalize-space()='Open Docs']",
          css: 'a.docs-link',
          inShadowDom: false,
          frameXPaths: [],
        },
      },
      {
        id: 'mw-5',
        timestamp: 500,
        type: 'switchWindow',
        windowIndex: 1,
        url: 'https://docs.example.com',
      },
      { id: 'mw-6', timestamp: 600, type: 'screenshot', value: 'docs_tab.png' },
      { id: 'mw-7', timestamp: 700, type: 'closeWindow', windowIndex: 1 },
      {
        id: 'mw-8',
        timestamp: 800,
        type: 'switchWindow',
        windowIndex: 0,
        url: 'https://app.example.com',
      },
    ];

    const pwTs = generateCode('playwright-ts', multiWindowFlow, { testName: 'Multi Tab' });
    expect(pwTs).toContain('async ({ page, context })');
    expect(pwTs).toContain('window.scrollTo(x, y)');
    expect(pwTs).toContain('screenshots/after_scroll.png');
    expect(pwTs).toContain('expect.poll(() => context.pages().length).toBeGreaterThan(1)');
    expect(pwTs).toContain('await activePage.close();');

    const pwPy = generateCode('playwright-py', multiWindowFlow, { testName: 'Multi Tab' });
    expect(pwPy).toContain('window.scrollTo(x, y)');
    expect(pwPy).toContain('screenshots/after_scroll.png');
    expect(pwPy).toContain('context.wait_for_event("page")');
    expect(pwPy).toContain('active_page.close()');

    const selPy = generateCode('selenium-py', multiWindowFlow, { testName: 'Multi Tab' });
    expect(selPy).toContain('window.scrollTo(arguments[0], arguments[1]);');
    expect(selPy).toContain('driver.save_screenshot("screenshots/after_scroll.png")');
    expect(selPy).toContain('driver.switch_to.window(driver.window_handles[1])');
    expect(selPy).toContain('driver.close()');

    const selJava = generateCode('selenium-java', multiWindowFlow, { testName: 'Multi Tab' });
    expect(selJava).toContain('JavascriptExecutor');
    expect(selJava).toContain('TakesScreenshot');
    expect(selJava).toContain('getWindowHandles()');
    expect(selJava).toContain('driver.close();');

    const rbBrowser = generateCode('robot-browser', multiWindowFlow, { testName: 'Multi Tab' });
    expect(rbBrowser).toContain('    Scroll To    vertical=720    horizontal=0');
    expect(rbBrowser).toContain('    Take Screenshot    filename=after_scroll    fullPage=True');
    expect(rbBrowser).toContain('    Switch Page    NEW');
    expect(rbBrowser).toContain('    Close Page');

    const rbSel = generateCode('robot-selenium', multiWindowFlow, { testName: 'Multi Tab' });
    expect(rbSel).toContain('    Execute Javascript    window.scrollTo(0, 720);');
    expect(rbSel).toContain('    Capture Page Screenshot    after_scroll.png');
    expect(rbSel).toContain('    Switch Window    NEW');
    expect(rbSel).toContain('    Close Window');
    expect(rbSel).toContain('    Switch Window    MAIN');

    for (const fw of FRAMEWORK_LIST) {
      const out = generateCode(fw.id, multiWindowFlow, { testName: 'Multi Tab' });
      expect(out).not.toMatch(/waitForTimeout|time\.sleep|Thread\.sleep|\bSleep\s{4}/);
    }
  });

  it('generates goBack, goForward, and reload across all 6 frameworks', () => {
    const historyFlow: RecordedStep[] = [
      { id: 'h-1', timestamp: 100, type: 'navigate', url: 'https://app.example.com/a' },
      { id: 'h-2', timestamp: 200, type: 'navigate', url: 'https://app.example.com/b' },
      { id: 'h-3', timestamp: 300, type: 'goBack', url: 'https://app.example.com/a' },
      { id: 'h-4', timestamp: 400, type: 'goForward', url: 'https://app.example.com/b' },
      { id: 'h-5', timestamp: 500, type: 'reload', url: 'https://app.example.com/b' },
    ];

    expect(generateCode('playwright-ts', historyFlow, { testName: 'History' })).toContain(
      'await page.goBack();\n  await page.goForward();\n  await page.reload();'
    );
    expect(generateCode('playwright-py', historyFlow, { testName: 'History' })).toContain(
      'page.go_back()\n    page.go_forward()\n    page.reload()'
    );
    expect(generateCode('selenium-py', historyFlow, { testName: 'History' })).toContain(
      'driver.back()\n        driver.forward()\n        driver.refresh()'
    );
    expect(generateCode('selenium-java', historyFlow, { testName: 'History' })).toContain(
      'driver.navigate().back();\n      driver.navigate().forward();\n      driver.navigate().refresh();'
    );
    expect(generateCode('robot-browser', historyFlow, { testName: 'History' })).toContain(
      '    Go Back\n    Go Forward\n    Reload'
    );
    const rbSel = generateCode('robot-selenium', historyFlow, { testName: 'History' });
    expect(rbSel).toContain('    Go Back');
    expect(rbSel).toContain('    Reload Page');
  });

  it('generates openNewTab cleanly across all 6 frameworks', () => {
    const newTabFlow: RecordedStep[] = [
      { id: 'nt-1', timestamp: 100, type: 'navigate', url: 'https://site-a.example.com' },
      { id: 'nt-2', timestamp: 200, type: 'openNewTab', url: 'https://site-b.example.com', windowIndex: 1 },
      {
        id: 'nt-3',
        timestamp: 300,
        type: 'click',
        locators: {
          xpath: "//button[@id='continue']",
          css: '#continue',
          inShadowDom: false,
          frameXPaths: [],
        },
      },
    ];

    expect(generateCode('playwright-ts', newTabFlow, { testName: 'New Tab' })).toContain(
      'activePage = await context.newPage();\n  await activePage.goto("https://site-b.example.com");'
    );
    expect(generateCode('playwright-py', newTabFlow, { testName: 'New Tab' })).toContain(
      'active_page = context.new_page()\n    active_page.goto("https://site-b.example.com")'
    );
    expect(generateCode('selenium-py', newTabFlow, { testName: 'New Tab' })).toContain(
      'driver.switch_to.new_window("tab")\n        driver.get("https://site-b.example.com")'
    );
    expect(generateCode('selenium-java', newTabFlow, { testName: 'New Tab' })).toContain(
      'driver.switchTo().newWindow(WindowType.TAB);\n      driver.get("https://site-b.example.com");'
    );
    expect(generateCode('robot-browser', newTabFlow, { testName: 'New Tab' })).toContain(
      '    New Page    https://site-b.example.com'
    );
    expect(generateCode('robot-selenium', newTabFlow, { testName: 'New Tab' })).toContain(
      "    Execute Javascript    window.open('about:blank', '_blank');\n    Switch Window    NEW\n    Go To    https://site-b.example.com"
    );
  });
});
