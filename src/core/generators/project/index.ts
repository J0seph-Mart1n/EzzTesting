import type { GeneratorOptions, RecordedStep, TargetFramework } from '../../types/ir';
import type { GeneratedProjectBundle } from './semanticModel';
import { generateRobotProject } from './robotProject';
import { generatePlaywrightPyProject } from './playwrightPyProject';
import { generatePlaywrightTsProject } from './playwrightTsProject';
import { generateSeleniumPyProject } from './seleniumPyProject';
import { generateSeleniumJavaProject } from './seleniumJavaProject';

export type {
  FileLanguage,
  GeneratedProjectBundle,
  GeneratedProjectFile,
  LocatorSymbol,
  PageModel,
  ProjectLayer,
  SemanticProjectModel,
  SemanticStep,
} from './semanticModel';

export function generateProjectBundle(
  framework: TargetFramework,
  steps: readonly RecordedStep[],
  options: GeneratorOptions = { testName: 'Recorded Test Flow' }
): GeneratedProjectBundle {
  switch (framework) {
    case 'robot-browser':
      return generateRobotProject(steps, options, 'browser');
    case 'robot-selenium':
      return generateRobotProject(steps, options, 'selenium');
    case 'playwright-py':
      return generatePlaywrightPyProject(steps, options);
    case 'playwright-ts':
      return generatePlaywrightTsProject(steps, options);
    case 'selenium-py':
      return generateSeleniumPyProject(steps, options);
    case 'selenium-java':
      return generateSeleniumJavaProject(steps, options);
  }
}
