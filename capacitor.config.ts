import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.jstosint.app',
  appName: 'JST-OSINT V.1',
  webDir: 'dist',
  plugins: {
    CapacitorHttp: {
      enabled: false
    }
  },
  server: {
    androidScheme: 'https',
    cleartext: false
  }
};

export default config;
