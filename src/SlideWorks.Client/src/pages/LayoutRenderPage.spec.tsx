import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { layoutReview, templateEditor } from '../test-support/fixtures/templates';
import { stubApi } from '../test-support/stubApi';
import { stubTemplateAssets } from '../test-support/stubTemplateAssets';
import type { LayoutReviewView } from '../templates/types';
import type { LayoutFinding } from './LayoutRenderPage';

const TOKEN = 'layout-token';
const SESSION = `/api/render/${encodeURIComponent(`draft:${templateEditor.id}@0`)}/session`;
const route = {
  hooksConfig: { route: `/render/layout#token=${TOKEN}&template=${templateEditor.id}&version=0` },
};

const choose = (page: Page, review: LayoutReviewView) =>
  page.getByTestId('layout-file').setInputFiles({
    name: 'layout.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        draft: { manifest: templateEditor.manifest, assets: templateEditor.assets },
        review,
      }),
    ),
  });

const root = (page: Page) => page.getByTestId('layout-render-page');

async function resultOf(page: Page) {
  await expect(root(page)).toHaveAttribute('data-settled', 'true');
  await expect(root(page)).not.toHaveAttribute('data-error', /.*/);
  return JSON.parse((await root(page).getAttribute('data-result')) ?? '') as {
    findings: LayoutFinding[];
    notChecked: string[];
  };
}

test('a layout that is too tall is measured with its class, its box and no server prefix', async ({
  mount,
  page,
}) => {
  await stubApi(page, { [SESSION]: { json: {} } });
  await stubTemplateAssets(page, templateEditor.id);
  await mount(<AppRoutes />, route);
  await choose(page, {
    ...layoutReview,
    layout: {
      ...layoutReview.layout,
      css: `${layoutReview.layout.css} .${layoutReview.layout.tree.root[0].classes[0]} { min-height: 1000px; }`,
    },
  });

  const { findings } = await resultOf(page);
  const chart = findings.find(({ element }) => element === 'chart');
  expect(chart).toMatchObject({ check: 'safeArea', render: 'maximum' });
  expect(chart?.box?.bottom).toBeGreaterThan(996);
  expect(chart?.message).toBe(
    `chart at x ${chart?.box?.left}–${chart?.box?.right}, y ${chart?.box?.top}–${chart?.box?.bottom}`,
  );
  expect(JSON.stringify(findings)).not.toContain('cl-');
  await expect(page.getByTestId('layout-render-dark')).toHaveCount(0);
  expect(await page.evaluate(() => window.location.hash)).toBe('');
});

test('a layout for either surface is drawn on dark too, and one that cannot be drawn is a finding', async ({
  mount,
  page,
}) => {
  await stubApi(page, { [SESSION]: { json: {} } });
  await stubTemplateAssets(page, templateEditor.id);
  await mount(<AppRoutes />, route);
  await choose(page, { ...layoutReview, surface: 'either', name: 'not-this-one' });

  const { findings } = await resultOf(page);
  expect(findings.map(({ check, render }) => `${check} ${render}`)).toEqual([
    'drawn maximum',
    'drawn sample',
    'drawn dark',
  ]);
});

test('with a token the server refuses, the page says why', async ({ mount, page }) => {
  await stubApi(page, { [SESSION]: { status: 404, json: { error: 'Preview not found' } } });
  await mount(<AppRoutes />, route);
  await choose(page, layoutReview);

  await expect(root(page)).toHaveAttribute('data-settled', 'true');
  await expect(root(page)).toHaveAttribute('data-error', 'Preview not found');
});
