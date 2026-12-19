# AGENTS.md

Operational guidelines and architectural invariants for the **Test Recorder Browser Extension** (WXT + Manifest V3 + TypeScript + React). All automated coding agents and contributors must follow these rules before modifying or adding code.

---

## 1. Architectural Invariants

1. **IR-First Decoupling:** Never emit framework-specific code (Playwright, Selenium, Robot) inside DOM listeners or content scripts. Every recorded interaction must normalize into a `RecordedStep` inside the Intermediate Representation (`src/core/types/ir.ts`). Generators consume `RecordedStep[]` exclusively.
2. **Pure Core Modules:** Keep `src/core/locator/`, `src/core/recorder/stepOptimizer.ts`, and `src/core/generators/` free of `chrome.*` or `browser.*` extension APIs. They must run cleanly in Vitest + `jsdom` without browser mocks.
3. **Single Source of Truth for State:** Recording status (`idle | recording | paused`), `assertMode`, `activeTabId`, and `steps[]` live in `src/core/storage/sessionStore.ts` (`chrome.storage.session` with `chrome.storage.local` fallback). UI components render from storage/message updates and never mutate steps locally without persisting.

---

## 2. Coding Conventions

- **Strict TypeScript:** `strict: true` is mandatory. Do not use `any`, `@ts-ignore`, or non-null assertions (`!`) without an inline justification. Prefer `unknown` with explicit type guards.
- **Typed Messaging Only:** Every message passed between `sidepanel`, `background`, and `content` must be declared as a discriminated union in `src/core/types/messages.ts`. Never pass untyped string actions.
- **Small, Pure Functions:** Code emitters, XPath tier resolvers, and step optimizers must be deterministic pure functions. Avoid mutating input arrays (`steps`); return new arrays.
- **Centralized Escaping:** Never hand-roll quote escaping inside individual generators. Use shared helpers in `src/utils/stringEscape.ts` for TypeScript, Python, Java, Robot Framework, and XPath `concat()` literals.
- **UI Isolation:** Keep React components in `src/entrypoints/sidepanel/components/` presentational. Keep business logic, locator resolution, and code formatting inside `src/core/`.
- **Naming:**
  - Files: `camelCase.ts` for core logic/utils, `PascalCase.tsx` for React components.
  - Generators: `<framework><Lang>.ts` exporting a named emitter matching `GeneratorFn`.

---

## 3. Manifest V3 (MV3) Security & Lifecycle Constraints

- **Zero Dynamic Code Execution:** Strictly forbidden under MV3 CSP: `eval()`, `new Function()`, `setTimeout("string")`, inline `<script>` tags, or fetching/executing remote code. All syntax highlighters (CodeMirror 6) and templates must be bundled locally by WXT.
- **Stateless Service Worker:** Treat `src/entrypoints/background.ts` as ephemeral—Chrome suspends it after ~30 seconds of inactivity. Never store recording sessions, tab IDs, or step buffers in module-level `let` variables; always read/write through `sessionStore.ts`.
- **Minimal Permissions:** Do not add permissions to `wxt.config.ts` unless strictly required. Keep permissions limited to `sidePanel`, `activeTab`, `scripting`, `storage`, `tabs`, and `webNavigation`.
- **Listener Hygiene & Capture Phase:**
  - Attach DOM capture listeners with `{ capture: true }` so site scripts calling `stopPropagation()` cannot drop user actions.
  - On `STOP`, detach every registered listener using the exact same function references and capture flags, flush any pending 400ms input debounce timers, and unmount the highlight overlay from the DOM.
- **Recorder UI Isolation:** Every DOM node injected by the extension (hover highlight box, tooltip) must carry `data-recorder-ui="true"`. Event capture handlers must immediately return if `target.closest('[data-recorder-ui="true"]')` matches.
- **No Credential Leakage:** Any element matching `input[type="password"]` or `autocomplete="current-password" | "new-password"` must set `isSensitive: true` and store a redacted placeholder in `value`. Never persist plaintext passwords in `chrome.storage` or generated scripts.
- **SPA & Frame Re-Injection:** Handle full reloads (`chrome.tabs.onUpdated`) and client-side routing (`chrome.webNavigation.onHistoryStateUpdated`) cleanly. Guard content script initialization with an idempotency flag so re-injection never duplicates listeners.

---

## 4. XPath & Locator Quality Rules

Every locator produced by `src/core/locator/xpathGenerator.ts` must enforce these rules in order:

### Tiered Priority
1. **Tier 1 — Test & Stable Attributes:** Prefer `data-testid`, `data-test`, `data-cy`, stable `id`, `name`, `aria-label`, `placeholder`, `title` (in that priority order).
2. **Tier 2 — Semantic Tag + Normalized Text:** For interactive elements (`button`, `a`, `[role="button"]`, `[role="tab"]`, `[role="menuitem"]`) with concise non-empty text (less than 60 chars), generate `//tag[normalize-space()='Exact Text']`.
3. **Tier 3 — Anchored Relative Path:** Find the nearest ancestor with a unique Tier 1 attribute and build the shortest downward relative path (e.g., `//form[@id='checkout']//button[2]`).
4. **Tier 4 — Positional Fallback:** Only emit indexed paths from `//body` when Tiers 1–3 fail. Never emit `/html/body/...` if a shorter anchored path exists.

### Hard Constraints
- **Dynamic Attribute Rejection (`dynamicFilter.ts`):** Reject any `id` or `class` matching UUIDs, React `:r*:` IDs, Emotion/MUI/Styled-Components hashes (`css-*`, `sc-*`), or tokens containing 4+ consecutive digits.
- **Mandatory Uniqueness Validation:** Before returning any candidate XPath, verify:
  ```ts
  document.evaluate(
    xpath,
    rootDoc,
    null,
    XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
    null
  ).snapshotLength === 1
  ```
  If `snapshotLength` is not `1`, refine with parent context or explicit 1-based positional index until unique.
- **Safe XPath Quoting:** If text or attribute values contain `'`, wrap in double quotes `"..."`; if they contain both `'` and `"`, generate an XPath `concat(...)` expression.
- **Shadow DOM Handling:** Inspect `event.composedPath()`. If any ancestor is a `ShadowRoot`, set `inShadowDom: true`, populate `shadowWarning`, and emit a valid CSS selector fallback (standard XPath cannot pierce Shadow DOM).
- **Iframe Chains:** Resolve nested frames from outermost to innermost via `window.frameElement` and store ordered XPaths in `locators.frameXPaths`.

---

## 5. Multi-Framework Generator Standards

All 6 emitters in `src/core/generators/` must implement:

```ts
export type GeneratorFn = (
  steps: readonly RecordedStep[],
  options: { testName: string }
) => string;
```

### Framework-Specific Rules
- **Playwright (`playwrightTs.ts`, `playwrightPy.ts`):**
  - Rely on built-in auto-waiting; never emit `waitForTimeout` or `time.sleep`.
  - Default to `xpath=` prefix (`page.locator("xpath=...")`); automatically switch to CSS locator when `locators.inShadowDom` is `true`.
  - Chain `frameLocator(...)` for non-empty `frameXPaths`.
  - Use web-first assertions (`expect(locator).toBeVisible()`, `toHaveText()`, `toHaveValue()`).
- **Selenium (`seleniumPy.ts`, `seleniumJava.ts`):**
  - Never emit raw `find_element` without synchronization or `time.sleep`/`Thread.sleep`. Wrap lookups in `WebDriverWait` with `ExpectedConditions` (`element_to_be_clickable` for clicks, `visibility_of_element_located` for inputs/assertions).
  - Switch frames cleanly (`switch_to.frame` / `switchTo().frame`) and restore `default_content` / `defaultContent()` after frame steps.
  - For Shadow DOM steps, include a clear comment warning and use CSS shadow-root traversal (`shadow_root` / `getShadowRoot()`).
- **Robot Framework (`robotBrowser.ts`, `robotSelenium.ts`):**
  - Maintain strict 4-space argument separation (`    `) between keywords and arguments.
  - `robotBrowser.ts`: Use `Library    Browser`, `New Browser`, `New Page`, `Click`, `Fill Text`, `Select Options By`, and `Wait For Elements State` (auto-waiting).
  - `robotSelenium.ts`: Use `Library    SeleniumLibrary`, `Open Browser`, explicit `Wait Until Element Is Visible` before interactions, and `Select Frame` / `Unselect Frame` for iframes.
- **Sensitive Values:** When `step.isSensitive` is `true`, emit environment variable lookups—never hardcoded strings:
  - TS: `process.env.TEST_PASSWORD ?? ''`
  - Python: `os.environ["TEST_PASSWORD"]`
  - Java: `System.getenv("TEST_PASSWORD")`
  - Robot: `%{TEST_PASSWORD}`

---

## 6. Testing & Verification Standards

Every change to `src/core/` requires automated Vitest coverage before completion.

### Required Test Suites
1. **`tests/xpathGenerator.test.ts`:**
   - Verifies Tier 1–4 precedence on realistic DOM fixtures (`jsdom`).
   - Confirms dynamic IDs (UUIDs, React `:r0:`, MUI `css-1x2y3z`, numeric suffixes) are skipped.
   - Confirms duplicate-matching candidates are disambiguated until `snapshotLength === 1`.
   - Verifies XPath quoting for single quotes, double quotes, and mixed quotes (`concat()`).
   - Verifies Shadow DOM detection flags `inShadowDom: true` with a non-empty CSS fallback.
2. **`tests/stepOptimizer.test.ts`:**
   - Confirms redundant `click` before `fill` on the same locator collapses into one `fill`.
   - Confirms `<label>` + synthetic `<input>` double-firing collapses into one step.
   - Confirms debounced typing produces one final value rather than per-keystroke steps.
3. **`tests/generators.test.ts`:**
   - Runs a shared canonical IR fixture covering **all** action types (`navigate`, `click`, `dblclick`, `fill`, `select`, `check`, `uncheck`, `press`, `assertVisible`, `assertText`, `assertValue`), password masking, nested `frameXPaths`, special quote characters, and a Shadow DOM step across all 6 generators.
   - Asserts zero raw password strings appear in output, explicit waits appear in Selenium/Robot-Selenium outputs, no `sleep`/`waitForTimeout` calls exist, and generated syntax is structurally valid.

### Mandatory Verification Checklist
Before finishing any task or PR, run and verify all commands exit with code `0`:

```bash
npm run typecheck   # tsc --noEmit
npm run test        # vitest run
npm run build       # wxt build (verifies clean .output/chrome-mv3 bundle)
```

Do not skip or weaken failing tests to force a passing build.