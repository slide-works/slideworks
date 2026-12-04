import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Native layout reads the window through useLayoutSize() only (D15). Anything else that reads the window or the device
// for layout goes stale on a fold.
const root = decodeURIComponent(new URL('..', import.meta.url).pathname);
const banned = /\b(Dimensions|useWindowDimensions)\b|Platform\.isPad/;

// Relative to the app root. Folders end with a slash.
const allowed = [
  'src/layout/useLayoutSize.ts',
  'src/screens/guest/useGuestImmersion.ts',
  'src/test-support/',
  // TODO: the guest app work moves these two to useLayoutSize.
  'src/listen/MiniPlayer.tsx',
  'src/listen/HeadphonesToast.tsx',
];

// Specs and tests may fake the window; the rule is about the code that ships.
const testFile = /\.(spec|test)\.tsx?$/;

export function reportBanned(path: string, source: string): string[] {
  if (
    testFile.test(path) ||
    allowed.some((a) => (a.endsWith('/') ? path.startsWith(a) : path === a))
  )
    return [];
  return source
    .split('\n')
    .flatMap((line, i) => (banned.test(line) ? [`${path}:${i + 1}: ${line.trim()}`] : []));
}

describe('layoutGuard', () => {
  it('layoutGuard_WhenSourceRead_ShouldUseUseLayoutSizeOnly', () => {
    const found: string[] = [];
    for (const dir of ['src', 'app']) {
      const files = readdirSync(join(root, dir), { recursive: true, withFileTypes: true });
      for (const entry of files) {
        if (!entry.isFile() || !/\.tsx?$/.test(entry.name)) continue;
        const path = relative(root, join(entry.parentPath, entry.name));
        found.push(...reportBanned(path, readFileSync(join(root, path), 'utf8')));
      }
    }
    expect(found).toEqual([]);
  });

  it('layoutGuard_WhenFileUsesDimensions_ShouldReportIt', () => {
    const sample =
      "import { Dimensions } from 'react-native';\nconst w = Dimensions.get('window');";
    expect(reportBanned('src/ui/Thing.tsx', sample)).toHaveLength(2);
    expect(reportBanned('src/ui/Thing.tsx', 'const x = Platform.isPad;')).toHaveLength(1);
    expect(reportBanned('src/ui/Thing.tsx', 'useWindowDimensions()')).toHaveLength(1);
    expect(reportBanned('src/layout/useLayoutSize.ts', sample)).toEqual([]);
    expect(reportBanned('src/test-support/renderScreen.tsx', sample)).toEqual([]);
    expect(reportBanned('src/ui/Thing.spec.tsx', sample)).toEqual([]);
  });
});
