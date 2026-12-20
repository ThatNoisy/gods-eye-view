import type { CapacitorConfig } from '@capacitor/cli';
import { normalizeServerUrl } from './scripts/ios-server-url.mjs';

/**
 * By default Capacitor bundles `dist` into the app, so the app installs and
 * launches with no local server. The globe and bundled datasets work without a
 * server (map tiles and live feeds still need a network). Setting
 * `GEV_IOS_SERVER_URL` is optional: it makes the app load a running God's Eye
 * View server so every relative `/api` call stays same-origin and the live
 * provider layers, whose keys stay on that server, become available.
 */
const serverUrl = normalizeServerUrl(process.env.GEV_IOS_SERVER_URL);
const cleartext = serverUrl?.startsWith('http://') ?? false;

const config: CapacitorConfig = {
  appId: 'ai.godseyeview.app',
  appName: "God's Eye View",
  webDir: 'dist',
  backgroundColor: '#0a0a0f',
  server: serverUrl
    ? {
        url: serverUrl,
        // An HTTP server is only sensible on the simulator or a trusted LAN.
        cleartext,
      }
    : {
        hostname: 'localhost',
        iosScheme: 'capacitor',
        cleartext: false,
      },
  ios: {
    // The page owns its layout and reads the safe-area insets itself.
    contentInset: 'never',
    backgroundColor: '#0a0a0f',
    allowsLinkPreview: false,
    limitsNavigationsToAppBoundDomains: false,
  },
};

export default config;
