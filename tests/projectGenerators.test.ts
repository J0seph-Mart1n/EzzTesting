import { describe, it, expect } from 'vitest';
import type { RecordedStep } from '../src/core/types/ir';
import { FRAMEWORK_LIST } from '../src/core/generators';
import { generateProjectBundle } from '../src/core/generators/project';
import { computeCrc32, createZipArchive } from '../src/utils/zipBuilder';

const CANARY_PASSWORD = 'UltraSecretPassword!77';

const MULTI_PAGE_IR: readonly RecordedStep[] = [
  {
    id: 'p-1',
    timestamp: 1000,
    type: 'navigate',
    url: 'https://shop.example.com/login',
  },
  {
    id: 'p-2',
    timestamp: 1100,
    type: 'fill',
    value: 'qa@example.com',
    locators: {
      xpath: "//input[@data-testid='email']",
      css: 'input[data-testid="email"]',
      aria: 'role=textbox[name="Email"]',
      inShadowDom: false,
      frameXPaths: [],
    },
  },
  {
    id: 'p-3',
    timestamp: 1200,
    type: 'fill',
    value: CANARY_PASSWORD,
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
    id: 'p-4',
    timestamp: 1300,
    type: 'click',
    locators: {
      xpath: "//button[normalize-space()='Sign In']",
      css: 'button.sign-in',
      aria: 'role=button[name="Sign In"]',
      inShadowDom: false,
      frameXPaths: [],
    },
  },
  {
    id: 'p-5',
    timestamp: 1400,
    type: 'navigate',
    url: 'https://shop.example.com/checkout/payment',
  },
  {
    id: 'p-6',
    timestamp: 1500,
    type: 'fill',
    value: '4242',
    locators: {
      xpath: "//input[@data-testid='card-last4']",
      css: 'input[data-testid="card-last4"]',
      inShadowDom: false,
      frameXPaths: ["//iframe[@id='payment-frame']"],
    },
  },
  {
    id: 'p-7',
    timestamp: 1600,
    type: 'click',
    locators: {
      xpath: "//button[@data-testid='pay-now']",
      css: 'checkout-widget >> button[data-testid="pay-now"]',
      inShadowDom: true,
      shadowWarning: 'Element is inside a Shadow DOM.',
      frameXPaths: [],
    },
  },
  {
    id: 'p-8',
    timestamp: 1700,
    type: 'assertText',
    value: 'Order Confirmed',
    locators: {
      xpath: "//h1[@data-testid='order-status']",
      css: 'h1[data-testid="order-status"]',
      inShadowDom: false,
      frameXPaths: [],
    },
  },
];

describe('3-Layer Production Project Generators', () => {
  it('generates all 3 layers (Gherkin, Workflows/Actions, Separate Locators) cleanly for all 6 frameworks', () => {
    for (const fw of FRAMEWORK_LIST) {
      const bundle = generateProjectBundle(fw.id, MULTI_PAGE_IR, {
        testName: 'Checkout Smoke Test',
      });

      expect(bundle.rootDir).toContain(fw.id);
      expect(bundle.files.length).toBeGreaterThanOrEqual(8);

      const gherkinFiles = bundle.files.filter((f) => f.layer === 'gherkin');
      const workflowFiles = bundle.files.filter((f) => f.layer === 'workflow');
      const actionFiles = bundle.files.filter((f) => f.layer === 'actions');
      const locatorFiles = bundle.files.filter((f) => f.layer === 'locators');

      expect(gherkinFiles.length).toBeGreaterThanOrEqual(1);
      expect(workflowFiles.length).toBeGreaterThanOrEqual(1);
      expect(actionFiles.length).toBeGreaterThanOrEqual(2);
      expect(locatorFiles.length).toBeGreaterThanOrEqual(2);

      // Layer 1 (Gherkin) must contain Given/When/Then and ZERO raw XPaths
      for (const gf of gherkinFiles) {
        expect(gf.content).toMatch(/\bGiven\b/);
        expect(gf.content).toMatch(/\bWhen\b/);
        expect(gf.content).toMatch(/\bThen\b/);
        expect(gf.content).not.toContain('//input');
        expect(gf.content).not.toContain('//button');
        expect(gf.content).not.toContain('xpath=');
        expect(gf.content).not.toContain('By.XPATH');
      }

      // Layer 3 (Locators) must contain separated page locator files for login & checkout_payment
      const locatorContent = locatorFiles.map((f) => f.content).join('\n');
      expect(locatorContent).toContain("//input[@data-testid='email']");
      expect(locatorContent).toContain("//iframe[@id='payment-frame']");
      expect(locatorContent).toContain('checkout-widget');

      // Security & synchronization invariants across EVERY file in the bundle
      for (const file of bundle.files) {
        expect(file.content).not.toContain(CANARY_PASSWORD);
        expect(file.content).not.toMatch(/waitForTimeout|time\.sleep|Thread\.sleep|\bSleep\s{4}/);
      }
    }
  });

  it('produces valid 4-space Robot Framework 3-layer resources for Browser & SeleniumLibrary', () => {
    const browserBundle = generateProjectBundle('robot-browser', MULTI_PAGE_IR, {
      testName: 'Checkout Smoke Test',
    });
    const browserLocators = browserBundle.files
      .filter((f) => f.layer === 'locators')
      .map((f) => f.content)
      .join('\n');
    expect(browserLocators).toContain('*** Variables ***');
    expect(browserLocators).toContain('xpath=//iframe[@id=\'payment-frame\'] >>> xpath=//input[@data-testid=\'card-last4\']');

    const seleniumBundle = generateProjectBundle('robot-selenium', MULTI_PAGE_IR, {
      testName: 'Checkout Smoke Test',
    });
    const seleniumActions = seleniumBundle.files
      .filter((f) => f.layer === 'actions')
      .map((f) => f.content)
      .join('\n');
    expect(seleniumActions).toContain('Wait Until Element Is Visible');
    expect(seleniumActions).toContain('Select Frame');
    expect(seleniumActions).toContain('Unselect Frame');
    expect(seleniumActions).toContain('%{TEST_PASSWORD}');
  });

  it('produces valid Selenium Python & Java BasePage with WebDriverWait and shadow_root / getShadowRoot', () => {
    const selPy = generateProjectBundle('selenium-py', MULTI_PAGE_IR, {
      testName: 'Checkout Smoke Test',
    });
    const pyBase = selPy.files.find((f) => f.path === 'pages/base_page.py');
    expect(pyBase?.content).toContain('WebDriverWait');
    expect(pyBase?.content).toContain('shadow_root.find_element');
    expect(pyBase?.content).toContain('switch_to.default_content()');

    const selJava = generateProjectBundle('selenium-java', MULTI_PAGE_IR, {
      testName: 'Checkout Smoke Test',
    });
    const javaBase = selJava.files.find((f) => f.path.endsWith('/pages/BasePage.java'));
    expect(javaBase?.content).toContain('WebDriverWait');
    expect(javaBase?.content).toContain('getShadowRoot().findElement');
    expect(javaBase?.content).toContain('driver.switchTo().defaultContent()');
  });

  it('handles empty steps gracefully for all 6 frameworks without throwing', () => {
    for (const fw of FRAMEWORK_LIST) {
      const bundle = generateProjectBundle(fw.id, [], { testName: 'Empty Project' });
      expect(bundle.files.length).toBeGreaterThan(0);
    }
  });

  it('supports scroll, screenshot, switchWindow, and closeWindow across all 6 3-layer projects', () => {
    const stepsWithWindows: RecordedStep[] = [
      ...MULTI_PAGE_IR,
      { id: 'w-1', timestamp: 1800, type: 'scroll', scrollX: 0, scrollY: 500 },
      { id: 'w-2', timestamp: 1900, type: 'screenshot', value: 'payment_view.png' },
      {
        id: 'w-3',
        timestamp: 2000,
        type: 'switchWindow',
        windowIndex: 1,
        url: 'https://shop.example.com/receipt',
      },
      { id: 'w-4', timestamp: 2100, type: 'closeWindow', windowIndex: 1 },
      {
        id: 'w-5',
        timestamp: 2200,
        type: 'switchWindow',
        windowIndex: 0,
        url: 'https://shop.example.com/checkout/payment',
      },
      { id: 'w-6', timestamp: 2300, type: 'goBack', url: 'https://shop.example.com/login' },
      { id: 'w-7', timestamp: 2400, type: 'goForward', url: 'https://shop.example.com/checkout/payment' },
      { id: 'w-8', timestamp: 2500, type: 'reload', url: 'https://shop.example.com/checkout/payment' },
      { id: 'w-9', timestamp: 2600, type: 'openNewTab', url: 'https://docs.example.com/help', windowIndex: 1 },
    ];

    for (const fw of FRAMEWORK_LIST) {
      const bundle = generateProjectBundle(fw.id, stepsWithWindows, {
        testName: 'Multi Window Flow',
      });
      const gherkin = bundle.files
        .filter((f) => f.layer === 'gherkin')
        .map((f) => f.content)
        .join('\n');
      expect(gherkin).toContain('scrolls to position (0, 500)');
      expect(gherkin).toContain('screenshot is captured as "payment_view.png"');
      expect(gherkin).toContain('switches to browser window 2');
      expect(gherkin).toContain('closes browser window 2');
      expect(gherkin).toContain('navigates back in browser history');
      expect(gherkin).toContain('navigates forward in browser history');
      expect(gherkin).toContain('refreshes the current page');
      expect(gherkin).toContain('opens a new tab to "https://docs.example.com/help"');

      const allContent = bundle.files.map((f) => f.content).join('\n');
      expect(allContent).not.toContain(CANARY_PASSWORD);
      expect(allContent).not.toMatch(/waitForTimeout|time\.sleep|Thread\.sleep|\bSleep\s{4}/);
    }
  });
});

describe('zipBuilder', () => {
  it('computes standard IEEE 802.3 CRC-32 accurately', () => {
    const bytes = new TextEncoder().encode('123456789');
    expect(computeCrc32(bytes)).toBe(0xcbf43926);
  });

  it('creates a structurally valid PKZIP archive for a generated project bundle', () => {
    const bundle = generateProjectBundle('playwright-py', MULTI_PAGE_IR, {
      testName: 'Checkout Smoke Test',
    });

    const zipBytes = createZipArchive(
      bundle.files.map((f) => ({ path: `${bundle.rootDir}/${f.path}`, content: f.content }))
    );

    const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
    // Local file header signature PK\x03\x04
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    // EOCD signature PK\x05\x06 at end - 22 bytes
    const eocdOffset = zipBytes.length - 22;
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
    // Entry count matches bundle.files.length
    expect(view.getUint16(eocdOffset + 10, true)).toBe(bundle.files.length);
  });
});
