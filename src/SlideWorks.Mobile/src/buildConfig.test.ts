import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The foldables' inner screens need a rotating app, an iOS build on a recent SDK and an Android build that is
// resizable (SW-1364 D5, D6). Each test fails when one of those is lost from the build config.

// The EAS image whose Xcode ships the iOS 27.1 SDK or later. Move it together with the paragraph in
// docs/mobile-release.md, "Why the iOS image is pinned".
const IOS_IMAGE = 'macos-tahoe-26.6-xcode-27.2';
const MIN_ANDROID_TARGET_SDK = 36;

// The target SDK React Native's own Gradle build uses when app.json sets none, read from the installed package.
function reactNativeTargetSdk(): number {
  const packageJson = createRequire(import.meta.url).resolve('react-native/package.json');
  const toml = readFileSync(join(dirname(packageJson), 'gradle', 'libs.versions.toml'), 'utf8');
  const match = /^targetSdk\s*=\s*"(\d+)"/m.exec(toml);
  if (!match) throw new Error('targetSdk not found in react-native gradle/libs.versions.toml');
  return Number(match[1]);
}

type Json = Record<string, unknown>;

function readText(name: string): string {
  return readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
}

// eas.json allows whole-line // comments. A line that starts with // is dropped; nothing inside a string is touched.
function stripLineComments(text: string): string {
  return text
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n');
}

const expo = (JSON.parse(readText('app.json')) as { expo: Json }).expo;
const eas = JSON.parse(stripLineComments(readText('eas.json'))) as { build: Record<string, Json> };

describe('build config', () => {
  it('appJson_WhenRead_ShouldLetScreensRotate', () => {
    expect(expo.orientation).toBe('default');
    expect((expo.ios as Json).supportsTablet).toBe(false);
  });

  it('easJson_WhenRead_ShouldPinTheIosImageOnEveryProfile', () => {
    const images = Object.fromEntries(
      Object.entries(eas.build).map(([profile, config]) => [
        profile,
        (config.ios as Json | undefined)?.image,
      ]),
    );

    expect(Object.keys(images).sort()).toEqual(['development', 'preview', 'production']);
    expect(images).toEqual({ development: IOS_IMAGE, preview: IOS_IMAGE, production: IOS_IMAGE });
  });

  it('appJson_WhenRead_ShouldNotOptOutOfResizability', () => {
    const text = JSON.stringify(expo);
    expect(text).not.toContain('PROPERTY_COMPAT_ALLOW_RESTRICTED_RESIZABILITY');
    expect(text).not.toContain('resizeableActivity');

    const plugins = expo.plugins as Array<string | [string, Json]>;
    const buildProperties = plugins.find(
      (p) => Array.isArray(p) && p[0] === 'expo-build-properties',
    ) as [string, { android?: { targetSdkVersion?: number } }] | undefined;
    const target = buildProperties?.[1].android?.targetSdkVersion;
    if (target !== undefined) expect(target).toBeGreaterThanOrEqual(MIN_ANDROID_TARGET_SDK);
  });

  it('reactNative_WhenInstalled_ShouldTargetApi36OrLater', () => {
    // With no targetSdkVersion in app.json, this is the effective target of the Android build.
    expect(reactNativeTargetSdk()).toBeGreaterThanOrEqual(MIN_ANDROID_TARGET_SDK);
  });
});
