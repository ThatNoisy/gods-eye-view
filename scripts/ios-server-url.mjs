/**
 * Validate and normalize the optional God's Eye View server an iOS build loads.
 *
 * The default iOS build bundles the Vue/Cesium page and needs no server. When
 * live provider layers are wanted, the page must be loaded from the server that
 * owns their `/api` brokers: a bundled page on `capacitor://localhost` would be
 * cross-origin to those routes, and the server deliberately refuses that.
 * Keeping the server URL a build input also keeps private provider keys out of
 * the IPA when a server is used.
 *
 * A URL is the server's public base, not an API route: no credentials, query
 * or fragment, and a trailing slash is removed so the page and its relative
 * `/api` calls share one origin and path prefix.
 * @param {unknown} value `GEV_IOS_SERVER_URL`, or any candidate.
 * @returns {string|null} The normalized base URL, or null when unset.
 */
export function normalizeServerUrl(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return null;
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(
      `GEV_IOS_SERVER_URL must be an http(s) URL, got ${JSON.stringify(raw)}`,
    );
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(
      `GEV_IOS_SERVER_URL must use http or https, got ${url.protocol}`,
    );
  }
  if (url.username || url.password) {
    throw new Error(
      'GEV_IOS_SERVER_URL must not contain a username or password',
    );
  }
  if (url.search || url.hash) {
    throw new Error('GEV_IOS_SERVER_URL must not contain a query or fragment');
  }
  const path = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${path}`;
}

/**
 * The warning an iOS build should print for this server URL, or null.
 * Plain HTTP exposes the app and its session traffic to the local network, so
 * it is accepted for the simulator and a trusted LAN but called out.
 * @param {string|null} serverUrl A normalized server URL.
 * @returns {string|null}
 */
export function serverUrlWarning(serverUrl) {
  if (!serverUrl || !serverUrl.startsWith('http://')) return null;
  return 'HTTP is for the simulator or a trusted LAN; use HTTPS on a device for microphone, clipboard and distributed builds.';
}
