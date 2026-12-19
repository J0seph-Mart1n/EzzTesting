import { describe, it, expect, beforeEach } from 'vitest';
import { isDynamicId, isDynamicClass, isStableId } from '../src/core/locator/dynamicFilter';
import {
  generateXPath,
  evaluateXPathCount,
  isUniqueMatch,
} from '../src/core/locator/xpathGenerator';
import {
  generateCssAndAria,
  SHADOW_DOM_WARNING,
} from '../src/core/locator/cssAriaFallback';
import { buildLocatorBundle } from '../src/core/locator/frameResolver';
import { escapeXPathLiteral } from '../src/utils/stringEscape';

describe('dynamicFilter', () => {
  it('rejects UUIDs, React IDs, Emotion/MUI/Styled hashes, and 4+ consecutive digits', () => {
    expect(isDynamicId('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
    expect(isDynamicId(':r0:')).toBe(true);
    expect(isDynamicId(':r1a2:')).toBe(true);
    expect(isDynamicId('«r5»')).toBe(true);
    expect(isDynamicId('css-1x2y3z')).toBe(true);
    expect(isDynamicId('sc-bdVaJa')).toBe(true);
    expect(isDynamicId('mui-12345')).toBe(true);
    expect(isDynamicId('field-987654')).toBe(true);
    expect(isDynamicId('123456')).toBe(true);
    expect(isDynamicClass('css-1dbjc4n')).toBe(true);
    expect(isDynamicClass('sc-AxjAm')).toBe(true);
    expect(isDynamicClass('jss142')).toBe(true);
  });

  it('accepts clean semantic stable IDs and classes', () => {
    expect(isStableId('login-form')).toBe(true);
    expect(isStableId('checkout_submit')).toBe(true);
    expect(isStableId('step-2')).toBe(true);
    expect(isDynamicClass('btn-primary')).toBe(false);
    expect(isDynamicClass('nav-link')).toBe(false);
  });
});

describe('escapeXPathLiteral', () => {
  it('handles plain strings, single quotes, double quotes, and mixed quotes via concat()', () => {
    expect(escapeXPathLiteral('Sign In')).toBe("'Sign In'");
    expect(escapeXPathLiteral("User's Profile")).toBe('"User\'s Profile"');
    expect(escapeXPathLiteral('Say "Hello"')).toBe('\'Say "Hello"\'');

    const mixed = `He said "don't"`;
    const expr = escapeXPathLiteral(mixed);
    expect(expr.startsWith('concat(')).toBe(true);

    document.body.innerHTML = `<button>He said "don't"</button>`;
    const xpath = `//button[normalize-space()=${expr}]`;
    expect(evaluateXPathCount(xpath, document)).toBe(1);
  });
});

describe('xpathGenerator - 4-tier priority & uniqueness validation', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('Tier 1: prioritizes data-testid > data-test > data-cy > stable id > name > aria-label > placeholder > title', () => {
    document.body.innerHTML = `
      <form id="auth-form">
        <input id="user-id" data-testid="username" data-test="u-test" data-cy="u-cy" name="user" aria-label="Username" placeholder="Enter username" title="User" />
        <input id="email-id" data-test="email-test" name="email" />
        <input id="phone-id" data-cy="phone-cy" name="phone" />
        <input id="stable-zip" name="zip" />
        <input id=":r0:" name="company" />
        <input id="550e8400-e29b-41d4-a716-446655440000" aria-label="Search docs" />
        <input id="css-1x2y3z" placeholder="Enter coupon" />
        <input id="item-12345" title="Discount code" />
      </form>
    `;

    const inputs = Array.from(document.querySelectorAll('input'));
    expect(generateXPath(inputs[0]!)).toBe("//input[@data-testid='username']");
    expect(generateXPath(inputs[1]!)).toBe("//input[@data-test='email-test']");
    expect(generateXPath(inputs[2]!)).toBe("//input[@data-cy='phone-cy']");
    expect(generateXPath(inputs[3]!)).toBe("//input[@id='stable-zip']");
    expect(generateXPath(inputs[4]!)).toBe("//input[@name='company']");
    expect(generateXPath(inputs[5]!)).toBe("//input[@aria-label='Search docs']");
    expect(generateXPath(inputs[6]!)).toBe("//input[@placeholder='Enter coupon']");
    expect(generateXPath(inputs[7]!)).toBe("//input[@title='Discount code']");

    for (const input of inputs) {
      const xp = generateXPath(input);
      expect(isUniqueMatch(xp, input, document)).toBe(true);
    }
  });

  it('Tier 2: generates normalized text XPath for interactive elements with concise text', () => {
    document.body.innerHTML = `
      <main>
        <button>  Sign   In  </button>
        <a href="/pricing">View Pricing</a>
        <div role="button">Continue to Checkout</div>
        <div role="tab">Billing History</div>
        <span role="menuitem">Log Out</span>
        <button id="long-text-btn">This button intentionally contains way more than sixty characters of descriptive text so it must skip Tier 2 text matching</button>
      </main>
    `;

    const [btn, link, roleBtn, roleTab, roleMenu, longBtn] = [
      document.querySelector('button')!,
      document.querySelector('a')!,
      document.querySelector('[role="button"]')!,
      document.querySelector('[role="tab"]')!,
      document.querySelector('[role="menuitem"]')!,
      document.getElementById('long-text-btn')!,
    ];

    expect(generateXPath(btn)).toBe("//button[normalize-space()='Sign In']");
    expect(generateXPath(link)).toBe("//a[normalize-space()='View Pricing']");
    expect(generateXPath(roleBtn)).toBe("//div[normalize-space()='Continue to Checkout']");
    expect(generateXPath(roleTab)).toBe("//div[normalize-space()='Billing History']");
    expect(generateXPath(roleMenu)).toBe("//span[normalize-space()='Log Out']");
    expect(generateXPath(longBtn)).toBe("//button[@id='long-text-btn']");
  });

  it('Tier 3: uses anchored relative path from nearest Tier 1 ancestor and disambiguates duplicates', () => {
    document.body.innerHTML = `
      <form id="checkout">
        <div class="actions">
          <button type="button">Cancel</button>
          <button type="submit">Pay</button>
        </div>
      </form>
      <section data-testid="row-1">
        <button>Delete</button>
      </section>
      <section data-testid="row-2">
        <button>Delete</button>
      </section>
      <div id="panel">
        <span class="badge">Active</span>
        <span class="badge">Active</span>
      </div>
    `;

    const row2Delete = document.querySelector('[data-testid="row-2"] button')!;
    const row2XPath = generateXPath(row2Delete);
    expect(row2XPath).toContain("//section[@data-testid='row-2']");
    expect(isUniqueMatch(row2XPath, row2Delete, document)).toBe(true);

    const secondBadge = document.querySelectorAll('#panel span')[1]!;
    const badgeXPath = generateXPath(secondBadge);
    expect(badgeXPath).toBe("//div[@id='panel']//span[2]");
    expect(isUniqueMatch(badgeXPath, secondBadge, document)).toBe(true);
  });

  it('Tier 4: falls back to shortest indexed path from //body when Tiers 1-3 fail', () => {
    document.body.innerHTML = `
      <div class="css-1a2b3c">
        <div>
          <span>First</span>
          <span>Second</span>
        </div>
      </div>
    `;

    const secondSpan = document.querySelectorAll('span')[1]!;
    const xp = generateXPath(secondSpan);
    expect(xp).toBe('//body/div/div/span[2]');
    expect(isUniqueMatch(xp, secondSpan, document)).toBe(true);
  });

  it('disambiguates elements with duplicate names or radio values uniquely', () => {
    document.body.innerHTML = `
      <form>
        <input type="radio" name="plan" value="free" />
        <input type="radio" name="plan" value="pro" />
      </form>
    `;

    const proRadio = document.querySelector('input[value="pro"]')!;
    const xp = generateXPath(proRadio);
    expect(xp).toBe("//input[@name='plan' and @value='pro']");
    expect(isUniqueMatch(xp, proRadio, document)).toBe(true);
  });

  it('handles quotes in attributes and text cleanly', () => {
    document.body.innerHTML = `
      <button>O'Connor's "Special" Deal</button>
      <input placeholder="What's your email?" />
    `;

    const btn = document.querySelector('button')!;
    const input = document.querySelector('input')!;

    const btnXPath = generateXPath(btn);
    expect(btnXPath).toContain('concat(');
    expect(isUniqueMatch(btnXPath, btn, document)).toBe(true);

    const inputXPath = generateXPath(input);
    expect(inputXPath).toBe('//input[@placeholder="What\'s your email?"]');
    expect(isUniqueMatch(inputXPath, input, document)).toBe(true);
  });
});

describe('cssAriaFallback & Shadow DOM detection', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('detects Shadow DOM elements, sets inShadowDom + warning, and produces pierced CSS fallback', () => {
    const host = document.createElement('custom-card');
    host.setAttribute('data-testid', 'profile-card');
    document.body.appendChild(host);

    const shadow = host.attachShadow({ mode: 'open' });
    const innerBtn = document.createElement('button');
    innerBtn.setAttribute('data-testid', 'save-profile');
    innerBtn.textContent = 'Save Profile';
    shadow.appendChild(innerBtn);

    const bundle = buildLocatorBundle(innerBtn, [innerBtn, shadow, host, document.body]);
    expect(bundle.inShadowDom).toBe(true);
    expect(bundle.shadowWarning).toBe(SHADOW_DOM_WARNING);
    expect(bundle.css).toContain('custom-card[data-testid="profile-card"]');
    expect(bundle.css).toContain('button[data-testid="save-profile"]');
    expect(bundle.aria).toBe('role=button[name="Save Profile"]');
  });

  it('generates ARIA locators for labeled inputs and buttons', () => {
    document.body.innerHTML = `
      <label for="email-input">Email Address</label>
      <input id="email-input" type="email" />
      <button>Create Account</button>
    `;

    const email = document.getElementById('email-input')!;
    const btn = document.querySelector('button')!;

    expect(generateCssAndAria(email).aria).toBe('role=textbox[name="Email Address"]');
    expect(generateCssAndAria(btn).aria).toBe('role=button[name="Create Account"]');
  });
});
