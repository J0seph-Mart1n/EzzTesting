import type {
  GeneratorFn,
  GeneratorOptions,
  RecordedStep,
  TargetFramework,
} from '../types/ir';
import { generatePlaywrightTs } from './playwrightTs';
import { generatePlaywrightPy } from './playwrightPy';
import { generateSeleniumPy } from './seleniumPy';
import { generateSeleniumJava } from './seleniumJava';
import { generateRobotBrowser } from './robotBrowser';
import { generateRobotSelenium } from './robotSelenium';

export interface FrameworkMeta {
  id: TargetFramework;
  label: string;
  shortLabel: string;
  language: 'typescript' | 'python' | 'java' | 'robot';
  generator: GeneratorFn;
}

export const FRAMEWORK_REGISTRY: Record<TargetFramework, FrameworkMeta> = {
  'playwright-ts': {
    id: 'playwright-ts',
    label: 'Playwright (TypeScript)',
    shortLabel: 'Playwright TS',
    language: 'typescript',
    generator: generatePlaywrightTs,
  },
  'playwright-py': {
    id: 'playwright-py',
    label: 'Playwright (Python)',
    shortLabel: 'Playwright Py',
    language: 'python',
    generator: generatePlaywrightPy,
  },
  'selenium-py': {
    id: 'selenium-py',
    label: 'Selenium (Python)',
    shortLabel: 'Selenium Py',
    language: 'python',
    generator: generateSeleniumPy,
  },
  'selenium-java': {
    id: 'selenium-java',
    label: 'Selenium (Java)',
    shortLabel: 'Selenium Java',
    language: 'java',
    generator: generateSeleniumJava,
  },
  'robot-browser': {
    id: 'robot-browser',
    label: 'Robot Framework (Browser Library)',
    shortLabel: 'Robot Browser',
    language: 'robot',
    generator: generateRobotBrowser,
  },
  'robot-selenium': {
    id: 'robot-selenium',
    label: 'Robot Framework (SeleniumLibrary)',
    shortLabel: 'Robot Selenium',
    language: 'robot',
    generator: generateRobotSelenium,
  },
};

export const FRAMEWORK_LIST: readonly FrameworkMeta[] = Object.values(FRAMEWORK_REGISTRY);

export function generateCode(
  framework: TargetFramework,
  steps: readonly RecordedStep[],
  options: GeneratorOptions = { testName: 'Recorded Test Flow' }
): string {
  return FRAMEWORK_REGISTRY[framework].generator(steps, options);
}

export {
  generatePlaywrightTs,
  generatePlaywrightPy,
  generateSeleniumPy,
  generateSeleniumJava,
  generateRobotBrowser,
  generateRobotSelenium,
};
