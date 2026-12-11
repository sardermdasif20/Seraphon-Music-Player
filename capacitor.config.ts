import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.seraphon.player',
  appName: 'Seraphon',
  webDir: 'out',
  server: { androidScheme: 'https' },
  android: { backgroundColor: '#0e0d16', adjustMarginsForEdgeToEdge: 'auto', allowMixedContent: true },
};

export default config;
