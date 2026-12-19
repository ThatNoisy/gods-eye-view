#!/usr/bin/env node
/**
 * Build the web app, copy it into the iOS project, and verify the native
 * Capacitor config matches the optional server URL this build was given.
 *
 * Usage:
 *   npm run ios:sync
 *   GEV_IOS_SERVER_URL=https://globe.example.com npm run ios:sync
 *
 * `--skip-build` reuses an existing `dist` (useful when only the native files
 * changed). With no `GEV_IOS_SERVER_URL`, the app is fully bundled and needs no
 * local server: the globe and bundled datasets work, while server-backed live
 * feeds report their data source as unavailable. Set the URL only when you want
 * those live layers to use a running God's Eye View server.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { normalizeServerUrl, serverUrlWarning } from './ios-server-url.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const NATIVE_CONFIG = path.join(
  ROOT,
  'ios',
  'App',
  'App',
  'capacitor.config.json',
);
const WEB_INDEX = path.join(ROOT, 'ios', 'App', 'App', 'public', 'index.html');
const skipBuild = process.argv.includes('--skip-build');

function fail(message) {
  console.error(`ios:sync: ${message}`);
  process.exit(1);
}

function run(command, args, env = process.env) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    env,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.error) fail(result.error.message);
  if (result.status !== 0) fail(`${command} ${args.join(' ')} failed`);
}

let serverUrl;
try {
  serverUrl = normalizeServerUrl(process.env.GEV_IOS_SERVER_URL);
} catch (error) {
  fail(error.message);
}
if (!existsSync(path.join(ROOT, 'ios', 'App', 'App.xcodeproj'))) {
  fail('ios/App/App.xcodeproj is missing; restore the checked-in iOS project');
}
if (serverUrl) {
  const warning = serverUrlWarning(serverUrl);
  if (warning) console.warn(`ios:sync: ${warning}`);
  console.log(`ios:sync: server ${serverUrl}`);
} else {
  console.log(
    'ios:sync: bundled mode (no GEV_IOS_SERVER_URL); live provider layers will report unavailable',
  );
}

const env = { ...process.env };
if (serverUrl) env.GEV_IOS_SERVER_URL = serverUrl;
else delete env.GEV_IOS_SERVER_URL;
if (!skipBuild) run('npm', ['run', 'build'], env);
run('npx', ['cap', 'sync', 'ios'], env);

if (!existsSync(WEB_INDEX)) fail('cap sync did not copy dist into the iOS app');
let generated;
try {
  generated = JSON.parse(readFileSync(NATIVE_CONFIG, 'utf8'));
} catch (error) {
  fail(`could not read the generated Capacitor config: ${error.message}`);
}
if (serverUrl && generated?.server?.url !== serverUrl) {
  fail(
    `the iOS config does not point at ${serverUrl}; check capacitor.config.ts`,
  );
}
if (!serverUrl && generated?.server?.url) {
  fail('the iOS config still points at a server; check capacitor.config.ts');
}
console.log(
  'ios:sync: ready — open ios/App/App.xcodeproj or run npm run ios:open',
);
