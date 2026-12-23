import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'EdgeWARN',
    description:
      'Live weather on every new tab, with National Weather Service alerts for your location.',
    minimum_chrome_version: '116',
    permissions: ['alarms', 'notifications', 'offscreen', 'storage'],
    host_permissions: ['https://api.weather.gov/*', 'https://edgewarn.ashk3000.com/*'],
    // Only ever requested for the one server address the user saves.
    optional_host_permissions: ['https://*/*', 'http://*/*'],
    icons: {
      '16': '/icon/16.png',
      '32': '/icon/32.png',
      '48': '/icon/48.png',
      '96': '/icon/96.png',
      '128': '/icon/128.png',
    },
    action: {
      default_title: 'EdgeWARN',
      default_icon: {
        '16': '/icon/16.png',
        '32': '/icon/32.png',
        '48': '/icon/48.png',
      },
    },
  },
});
