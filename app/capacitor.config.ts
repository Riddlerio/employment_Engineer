import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.hotfixtycoon.app',
  appName: 'HOTFIX TYCOON',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
