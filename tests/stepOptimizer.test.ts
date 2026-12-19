import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  SENSITIVE_REDACTED_VALUE,
  type LocatorBundle,
  type RecordedStep,
} from '../src/core/types/ir';
import {
  appendAndOptimizeStep,
  optimizeSteps,
} from '../src/core/recorder/stepOptimizer';
import { EventCaptureEngine } from '../src/core/recorder/eventCapture';

function makeLocator(xpath: string, css: string, frameXPaths: string[] = []): LocatorBundle {
  return {
    xpath,
    css,
    inShadowDom: false,
    frameXPaths,
  };
}

describe('stepOptimizer', () => {
  it('collapses a redundant click immediately before fill on the same locator', () => {
    const emailLoc = makeLocator("//input[@data-testid='email']", 'input[data-testid="email"]');
    const steps: RecordedStep[] = [
      { id: '1', timestamp: 1000, type: 'click', locators: emailLoc },
      { id: '2', timestamp: 1200, type: 'fill', value: 'qa@example.com', locators: emailLoc },
    ];

    const optimized = optimizeSteps(steps);
    expect(optimized).toHaveLength(1);
    expect(optimized[0]?.type).toBe('fill');
    expect(optimized[0]?.value).toBe('qa@example.com');
  });

  it('preserves click followed by fill when targeting different elements', () => {
    const openBtn = makeLocator("//button[normalize-space()='Edit']", 'button.edit');
    const nameInput = makeLocator("//input[@name='fullName']", 'input[name="fullName"]');
    const steps: RecordedStep[] = [
      { id: '1', timestamp: 1000, type: 'click', locators: openBtn },
      { id: '2', timestamp: 1250, type: 'fill', value: 'Ada Lovelace', locators: nameInput },
    ];

    const optimized = optimizeSteps(steps);
    expect(optimized).toHaveLength(2);
    expect(optimized[0]?.type).toBe('click');
    expect(optimized[1]?.type).toBe('fill');
  });

  it('collapses <label> click + synthetic <input> event double-firing into one step', () => {
    const labelLoc = makeLocator("//label[@for='terms']", 'label[for="terms"]');
    const checkboxLoc = makeLocator("//input[@id='terms']", '#terms');

    const steps: RecordedStep[] = [
      { id: '1', timestamp: 2000, type: 'click', locators: labelLoc },
      { id: '2', timestamp: 2025, type: 'check', locators: checkboxLoc },
    ];

    const optimized = optimizeSteps(steps);
    expect(optimized).toHaveLength(1);
    expect(optimized[0]?.type).toBe('check');
    expect(optimized[0]?.locators?.xpath).toBe("//input[@id='terms']");
  });

  it('merges consecutive fill updates on the same element into one final value', () => {
    const searchLoc = makeLocator("//input[@placeholder='Search']", 'input[placeholder="Search"]');
    const steps: RecordedStep[] = [
      { id: '1', timestamp: 3000, type: 'fill', value: 'play', locators: searchLoc },
      { id: '2', timestamp: 3500, type: 'fill', value: 'playwright', locators: searchLoc },
      { id: '3', timestamp: 4000, type: 'fill', value: 'playwright recorder', locators: searchLoc },
    ];

    const optimized = optimizeSteps(steps);
    expect(optimized).toHaveLength(1);
    expect(optimized[0]?.type).toBe('fill');
    expect(optimized[0]?.value).toBe('playwright recorder');
    expect(optimized[0]?.timestamp).toBe(4000);
  });

  it('collapses rapid preceding clicks before dblclick on the same element', () => {
    const cellLoc = makeLocator("//td[@data-testid='cell-1']", 'td[data-testid="cell-1"]');
    const steps: RecordedStep[] = [
      { id: '1', timestamp: 5000, type: 'click', locators: cellLoc },
      { id: '2', timestamp: 5120, type: 'click', locators: cellLoc },
      { id: '3', timestamp: 5150, type: 'dblclick', locators: cellLoc },
    ];

    const optimized = optimizeSteps(steps);
    expect(optimized).toHaveLength(1);
    expect(optimized[0]?.type).toBe('dblclick');
  });

  it('deduplicates consecutive identical navigate steps and never mutates input arrays', () => {
    const original: readonly RecordedStep[] = [
      { id: '1', timestamp: 100, type: 'navigate', url: 'https://example.com/login' },
    ];

    const next = appendAndOptimizeStep(original, {
      id: '2',
      timestamp: 200,
      type: 'navigate',
      url: 'https://example.com/login',
    });

    expect(original).toHaveLength(1);
    expect(next).toHaveLength(1);
    expect(next).not.toBe(original);
  });

  it('merges consecutive scroll steps and deduplicates consecutive switchWindow to the same windowIndex', () => {
    const steps: RecordedStep[] = [
      { id: '1', timestamp: 100, type: 'scroll', scrollX: 0, scrollY: 200 },
      { id: '2', timestamp: 500, type: 'scroll', scrollX: 0, scrollY: 840 },
      { id: '3', timestamp: 900, type: 'switchWindow', windowIndex: 1, url: 'https://example.com/docs' },
      { id: '4', timestamp: 920, type: 'switchWindow', windowIndex: 1, url: 'https://example.com/docs' },
      { id: '5', timestamp: 940, type: 'navigate', url: 'https://example.com/docs' },
    ];

    const optimized = optimizeSteps(steps);
    expect(optimized).toHaveLength(2);
    expect(optimized[0]?.type).toBe('scroll');
    expect(optimized[0]?.scrollY).toBe(840);
    expect(optimized[1]?.type).toBe('switchWindow');
    expect(optimized[1]?.windowIndex).toBe(1);
  });

  it('drops redundant navigate immediately after goBack, goForward, or reload to the same URL', () => {
    const steps: RecordedStep[] = [
      { id: '1', timestamp: 100, type: 'goBack', url: 'https://example.com/home' },
      { id: '2', timestamp: 150, type: 'navigate', url: 'https://example.com/home' },
      { id: '3', timestamp: 500, type: 'reload', url: 'https://example.com/home' },
      { id: '4', timestamp: 560, type: 'navigate', url: 'https://example.com/home' },
      { id: '5', timestamp: 900, type: 'goForward', url: 'https://example.com/next' },
      { id: '6', timestamp: 950, type: 'navigate', url: 'https://example.com/next' },
      { id: '7', timestamp: 1200, type: 'openNewTab', url: 'https://example.com/other', windowIndex: 1 },
      { id: '8', timestamp: 1250, type: 'navigate', url: 'https://example.com/other' },
    ];

    const optimized = optimizeSteps(steps);
    expect(optimized).toHaveLength(4);
    expect(optimized.map((s) => s.type)).toEqual(['goBack', 'reload', 'goForward', 'openNewTab']);
  });
});

describe('EventCaptureEngine debouncing, masking, isolation & cleanup', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('debounces rapid keystrokes into a single fill step after 400ms', () => {
    document.body.innerHTML = `<input data-testid="search" type="text" />`;
    const input = document.querySelector('input')!;
    const captured: RecordedStep[] = [];
    const engine = new EventCaptureEngine((step) => captured.push(step));
    engine.start(false);

    input.value = 'p';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(150);

    input.value = 'pl';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    vi.advanceTimersByTime(150);

    input.value = 'playwright';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(captured).toHaveLength(0);

    vi.advanceTimersByTime(400);
    expect(captured).toHaveLength(1);
    expect(captured[0]?.type).toBe('fill');
    expect(captured[0]?.value).toBe('playwright');

    engine.stop();
  });

  it('masks password inputs and never stores plaintext values', () => {
    document.body.innerHTML = `<input data-testid="pwd" type="password" />`;
    const pwd = document.querySelector('input')!;
    const captured: RecordedStep[] = [];
    const engine = new EventCaptureEngine((step) => captured.push(step));
    engine.start(false);

    pwd.value = 'MyRealSecret123';
    pwd.dispatchEvent(new Event('input', { bubbles: true }));
    // Stop flushes pending debounced input immediately
    engine.stop();

    expect(captured).toHaveLength(1);
    expect(captured[0]?.isSensitive).toBe(true);
    expect(captured[0]?.value).toBe(SENSITIVE_REDACTED_VALUE);
    expect(JSON.stringify(captured)).not.toContain('MyRealSecret123');
  });

  it('ignores elements marked data-recorder-ui="true" and unmounts overlay on stop', () => {
    document.body.innerHTML = `
      <div data-recorder-ui="true"><button id="overlay-btn">Overlay</button></div>
      <button id="real-btn">Save</button>
    `;
    const captured: RecordedStep[] = [];
    const engine = new EventCaptureEngine((step) => captured.push(step));
    engine.start(false);

    expect(document.querySelector('[data-ezztesting-overlay="container"]')).not.toBeNull();

    document.getElementById('overlay-btn')!.click();
    expect(captured).toHaveLength(0);

    document.getElementById('real-btn')!.click();
    expect(captured).toHaveLength(1);

    engine.stop();
    expect(document.querySelector('[data-ezztesting-overlay="container"]')).toBeNull();

    // Events after stop are no longer captured
    document.getElementById('real-btn')!.click();
    expect(captured).toHaveLength(1);
  });

  it('intercepts clicks in Assert Mode without invoking page handlers', () => {
    document.body.innerHTML = `<button id="danger">Delete Account</button>`;
    const btn = document.getElementById('danger')!;
    const pageHandler = vi.fn();
    btn.addEventListener('click', pageHandler);

    const captured: RecordedStep[] = [];
    const engine = new EventCaptureEngine((step) => captured.push(step));
    engine.start(true);

    btn.click();
    expect(pageHandler).not.toHaveBeenCalled();
    expect(captured).toHaveLength(1);
    expect(captured[0]?.type).toBe('assertText');
    expect(captured[0]?.value).toBe('Delete Account');

    engine.stop();
  });

  it('debounces top-level scroll events into a single scroll step', () => {
    const captured: RecordedStep[] = [];
    const engine = new EventCaptureEngine((step) => captured.push(step));
    engine.start(false);

    Object.defineProperty(window, 'scrollY', { value: 180, configurable: true });
    window.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(200);

    Object.defineProperty(window, 'scrollY', { value: 640, configurable: true });
    window.dispatchEvent(new Event('scroll'));
    expect(captured).toHaveLength(0);

    vi.advanceTimersByTime(400);
    expect(captured).toHaveLength(1);
    expect(captured[0]?.type).toBe('scroll');
    expect(captured[0]?.scrollY).toBe(640);

    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    engine.stop();
  });
});
