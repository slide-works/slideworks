import tailwindcss from '@tailwindcss/vite';
import { defineConfig, devices } from '@playwright/experimental-ct-react';
import { isAbsolute, relative, resolve } from 'node:path';
import { outsideGuard } from './playwright/outsideGuard';
import { contractsDir } from './vite.config';

// tools/agent/ct-preview sets CT_PREVIEW_DIR: every screenshot is then written under that folder, outside the repo,
// so a render can be looked at. Playwright writes no actual image for a missing or a matching baseline.
const previewDir = process.env.CT_PREVIEW_DIR;

// Preview snapshots must never land in src, so a preview folder inside the repository is refused.
if (previewDir) {
  const repoRoot = resolve(contractsDir, '..', '..');
  const fromRepo = relative(repoRoot, resolve(previewDir));
  if (!fromRepo.startsWith('..') && !isAbsolute(fromRepo)) {
    throw new Error(
      `CT_PREVIEW_DIR (${previewDir}) is inside the repository (${repoRoot}): preview snapshots must be written outside it.`,
    );
  }
}

export default defineConfig({
  testDir: './src',
  testMatch: '**/*.spec.tsx',
  timeout: 30_000,
  // Each CI shard runs on a 4-vCPU runner. Every worker is a whole Chromium, so 4 workers starved each other; 3 is being measured against 2.
  workers: process.env.CI ? 3 : undefined,
  // Baselines are only ever drawn in CI's container, by CI or with tools/agent/ct-redraw (which passes
  // --update-snapshots): a run on the host against a missing baseline fails and writes nothing.
  updateSnapshots: previewDir ? 'all' : process.env.CI ? 'missing' : 'none',
  ...(previewDir && {
    snapshotPathTemplate: `${previewDir}/{testFilePath}-snapshots/{arg}{-projectName}{-snapshotSuffix}{ext}`,
  }),
  reporter: [['list'], ['html', { open: 'never' }]],
  expect: {
    // Baselines are drawn inside the same Docker image CI runs in, so
    // renders are near-deterministic and the budget can be a small absolute
    // one. The old 2% ratio was so lax that a full-page restyle of the
    // sparser (mostly-background) pages still passed against stale baselines.
    toHaveScreenshot: { maxDiffPixels: 250 },
  },
  use: {
    ...devices['Desktop Chrome'],
    // No test reaches the internet: see outsideGuard.
    launchOptions: { proxy: await outsideGuard() },
    // Tracing slows every test, so only CI's rerun of the failed tests sets CT_TRACE. Its playwright-report-<shard>
    // artifacts carry a trace for every test that failed twice.
    trace: process.env.CT_TRACE === 'retain-on-failure' ? 'retain-on-failure' : 'off',
    // Playwright CT bundles components with its own internal Vite instance —
    // it does not read plugins from vite.config.ts, so Tailwind has to be
    // registered here too or component screenshots render unstyled.
    ctViteConfig: {
      plugins: [tailwindcss()],
      resolve: { alias: { '@contracts': contractsDir } },
      // CT bundles a build, but mounts the dev-only pseudo-language through hooksConfig.lang (src/i18n/pseudoLanguage.ts).
      define: { __PSEUDO_LANGUAGE__: true },
    },
  },
});
