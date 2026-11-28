import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.daylist.personal',
  appName: '弦记',
  webDir: 'dist',
  loggingBehavior: 'none',
  android: { backgroundColor: '#ffffff', minWebViewVersion: 90 },
  plugins: { SystemBars: { style: 'LIGHT', initialViewportFitValueHint: 'cover' } },
  server: { errorPath: 'webview-error.html' },
};
export default config;
