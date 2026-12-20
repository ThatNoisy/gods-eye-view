import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');
const IOS = path.join(ROOT, 'ios', 'App', 'App');
const PROJECT = path.join(ROOT, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj');
const ASSETS = path.join(IOS, 'Assets.xcassets');

test('the iOS target is an iPhone/iPad app that resources the privacy manifest', () => {
  const project = readFileSync(PROJECT, 'utf8');
  assert.match(project, /IPHONEOS_DEPLOYMENT_TARGET = 15\.0;/);
  assert.match(project, /TARGETED_DEVICE_FAMILY = "1,2";/);
  assert.match(project, /ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;/);
  assert.match(project, /PrivacyInfo\.xcprivacy in Resources/);
});

test('the iOS app icon is a 1024px opaque PNG', async () => {
  const meta = await sharp(
    path.join(ASSETS, 'AppIcon.appiconset', 'AppIcon-1024.png'),
  ).metadata();
  assert.equal(meta.format, 'png');
  assert.equal(meta.width, 1024);
  assert.equal(meta.height, 1024);
  // App Store Connect rejects an alpha channel, even when every pixel is opaque.
  assert.equal(meta.hasAlpha, false);
});

test('the launch logo has every asset-catalogue scale', async () => {
  for (const [name, width, height] of [
    ['LaunchLogo.png', 400, 269],
    ['LaunchLogo@2x.png', 800, 538],
    ['LaunchLogo@3x.png', 1200, 806],
  ]) {
    const meta = await sharp(path.join(ASSETS, 'LaunchLogo.imageset', name))
      .metadata();
    assert.equal(meta.format, 'png');
    assert.equal(meta.width, width, name);
    assert.equal(meta.height, height, name);
  }
});

test('Info.plist declares the permissions and ATS policy the app uses', () => {
  const plist = readFileSync(path.join(IOS, 'Info.plist'), 'utf8');
  for (const key of [
    'NSMicrophoneUsageDescription',
    'NSLocationWhenInUseUsageDescription',
    'NSLocalNetworkUsageDescription',
    'NSAllowsLocalNetworking',
    'UIStatusBarStyle',
    'UILaunchStoryboardName',
  ]) {
    assert.match(plist, new RegExp(`<key>${key}</key>`), key);
  }
  assert.doesNotMatch(plist, /<key>NSAllowsArbitraryLoads<\/key>\s*<true\/>/);
});
