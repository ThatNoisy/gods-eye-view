#!/usr/bin/env node
/**
 * Generate the iOS app icon and launch-screen logo from `public/logo.svg`.
 * Run after `npx cap add ios` or whenever the logo changes:
 *
 *   npm run ios:assets
 *
 * The outputs are committed, so an Xcode build needs no image toolchain.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const LOGO = path.join(ROOT, 'public', 'logo.svg');
const ASSETS = path.join(ROOT, 'ios', 'App', 'App', 'Assets.xcassets');
const ICON_DIR = path.join(ASSETS, 'AppIcon.appiconset');
const LAUNCH_DIR = path.join(ASSETS, 'LaunchLogo.imageset');
const BACKGROUND = '#0a0a0f';

/** Fit the logo inside `width × height` on a transparent canvas. */
async function mark(svg, width, height) {
  return sharp(svg, { density: 384 })
    .resize(width, height, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();
}

/** An opaque iOS icon: Apple rejects transparency, so flatten and drop alpha. */
async function icon(svg) {
  const size = 1024;
  const inset = Math.round(size * 0.78);
  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: BACKGROUND,
    },
  })
    .composite([{ input: await mark(svg, inset, inset), gravity: 'centre' }])
    .flatten({ background: BACKGROUND })
    .removeAlpha()
    .png({ compressionLevel: 9 })
    .toBuffer();
}

const json = (value) => `${JSON.stringify(value, null, 2)}\n`;
const svg = await readFile(LOGO);

await mkdir(ICON_DIR, { recursive: true });
await writeFile(path.join(ICON_DIR, 'AppIcon-1024.png'), await icon(svg));
await writeFile(
  path.join(ICON_DIR, 'Contents.json'),
  json({
    images: [
      {
        filename: 'AppIcon-1024.png',
        idiom: 'universal',
        platform: 'ios',
        size: '1024x1024',
      },
    ],
    info: { author: 'xcode', version: 1 },
  }),
);

await mkdir(LAUNCH_DIR, { recursive: true });
const launchScales = [
  { scale: '1x', width: 400, height: 269 },
  { scale: '2x', width: 800, height: 538 },
  { scale: '3x', width: 1200, height: 806 },
];
for (const target of launchScales) {
  const suffix = target.scale === '1x' ? '' : `@${target.scale}`;
  await writeFile(
    path.join(LAUNCH_DIR, `LaunchLogo${suffix}.png`),
    await mark(svg, target.width, target.height),
  );
}
await writeFile(
  path.join(LAUNCH_DIR, 'Contents.json'),
  json({
    images: launchScales.map(({ scale }) => ({
      filename: `LaunchLogo${scale === '1x' ? '' : `@${scale}`}.png`,
      idiom: 'universal',
      scale,
    })),
    info: { author: 'xcode', version: 1 },
  }),
);

console.log('ios:assets: wrote AppIcon-1024.png and the launch logo');
