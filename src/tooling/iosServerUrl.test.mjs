import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeServerUrl,
  serverUrlWarning,
} from '../../scripts/ios-server-url.mjs';

test('an unset iOS server URL leaves the bundled shell in place', () => {
  assert.equal(normalizeServerUrl(undefined), null);
  assert.equal(normalizeServerUrl(''), null);
  assert.equal(normalizeServerUrl('   '), null);
});

test('the iOS server URL is the app base, without a trailing slash or query', () => {
  assert.equal(
    normalizeServerUrl('https://globe.example.com/'),
    'https://globe.example.com',
  );
  assert.equal(
    normalizeServerUrl('http://127.0.0.1:4173'),
    'http://127.0.0.1:4173',
  );
  assert.equal(
    normalizeServerUrl(' https://example.com/gev/ '),
    'https://example.com/gev',
  );
  assert.equal(
    normalizeServerUrl('https://example.com:8443/'),
    'https://example.com:8443',
  );
});

test('the iOS server URL refuses values the WebView cannot load as an app', () => {
  for (const value of [
    'globe.example.com',
    'ftp://globe.example.com',
    'https://user:secret@globe.example.com',
    'https://globe.example.com/?token=secret',
    'https://globe.example.com/#/map',
  ]) {
    assert.throws(() => normalizeServerUrl(value), { name: 'Error' }, value);
  }
});

test('only plain HTTP produces the local-network warning', () => {
  assert.match(
    serverUrlWarning('http://127.0.0.1:4173'),
    /HTTPS/,
  );
  assert.equal(serverUrlWarning('https://globe.example.com'), null);
  assert.equal(serverUrlWarning(null), null);
});
