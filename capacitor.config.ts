import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'de.hanziweg.app',
  appName: 'Hànzì Weg',
  webDir: 'dist',
  android: {
    backgroundColor: '#fbf6ee',
  },
  plugins: {
    LocalNotifications: {
      smallIcon: 'ic_stat_hanzi',
      iconColor: '#d7263d',
    },
  },
};

export default config;
