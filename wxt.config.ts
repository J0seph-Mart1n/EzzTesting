import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: ({ browser }) => {
    const basePermissions = [
      'activeTab',
      'scripting',
      'storage',
      'tabs',
      'webNavigation',
    ];

    if (browser === 'firefox') {
      return {
        name: 'EzzTesting Recorder',
        description:
          'Record browser interactions into resilient XPath IR and export Playwright, Selenium, and Robot Framework tests.',
        permissions: basePermissions,
        host_permissions: ['<all_urls>'],
        action: {
          default_title: 'Open EzzTesting Recorder',
        },
        sidebar_action: {
          default_title: 'EzzTesting Recorder',
          default_panel: 'sidepanel.html',
        },
        browser_specific_settings: {
          gecko: {
            id: 'ezztesting-recorder@ezztesting.dev',
            strict_min_version: '121.0',
          },
        },
      };
    }

    return {
      name: 'EzzTesting Recorder',
      description:
        'Record browser interactions into resilient XPath IR and export Playwright, Selenium, and Robot Framework tests.',
      permissions: ['sidePanel', ...basePermissions],
      host_permissions: ['<all_urls>'],
      action: {
        default_title: 'Open EzzTesting Recorder',
      },
      side_panel: {
        default_path: 'sidepanel.html',
      },
    };
  },
});
