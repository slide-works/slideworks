import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { LAYOUT_NAMES } from '../../slides/slots';
import { templateEditor } from '../../test-support/fixtures/templates';
import { stubTemplatesApi } from '../../test-support/stubTemplatesApi';
import { allowedLayouts } from '../slideTypes/allowedLayouts';
import { SLIDE_TYPES_TEST_IDS as IDS } from '../slideTypes/testIds';
import type { TemplateEditorView, TemplateManifest } from '../types';
import { EditorSlideTypes } from './EditorSlideTypes';

const draftWith = (manifest: Partial<TemplateManifest>): TemplateEditorView => ({
  ...templateEditor,
  manifest: { ...templateEditor.manifest, ...manifest },
});

const items = (page: Page) => page.getByTestId(IDS.item);
const namesOf = (page: Page) =>
  items(page).evaluateAll((all) => all.map((item) => item.getAttribute('data-layout-name')));

// Slides are drawn as their tiles near the screen: bring each one there.
async function showAll(page: Page) {
  for (const item of await items(page).all()) {
    await item.scrollIntoViewIfNeeded();
    await expect(item.getByTestId('slide-frame')).toHaveCount(1);
  }
}

// Every request for the API, or to anywhere but the server of the specs.
function watchRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol === 'data:' || url.protocol === 'blob:') return;
    if (url.hostname !== 'localhost' || url.pathname.startsWith('/api')) seen.push(url.href);
  });
  return seen;
}

test('draws every layout the template allows, asking for nothing', async ({ mount, page }) => {
  const requests = watchRequests(page);
  const failures: string[] = [];
  page.on('requestfailed', (request) => failures.push(request.url()));
  page.on('pageerror', (error) => failures.push(error.message));
  // Without the template's own files, which are its look and are read for the preview above too.
  const draft = draftWith({
    layouts: [...LAYOUT_NAMES],
    fonts: [],
    logos: { showOnDark: false },
    titleArt: { kind: 'none' },
  });
  await mount(<EditorSlideTypes draft={draft} />);

  await expect(items(page)).toHaveCount(LAYOUT_NAMES.length);
  expect(await namesOf(page)).toEqual([...LAYOUT_NAMES]);
  await showAll(page);
  await expect(page.getByTestId('layout-join')).toContainText('123 456');
  await expect(page.getByTestId('layout-quiz')).toHaveAttribute('data-stage', 'start');
  // A sample holds slots only, so the timer's tile has no clock.
  await expect(page.getByTestId('layout-timer')).toContainText('Group work');
  await expect(page.getByTestId('timer-time')).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  expect(requests).toEqual([]);
  expect(failures).toEqual([]);
});

test('shows only what a template that allows a few layouts allows', async ({ mount, page }) => {
  await mount(<EditorSlideTypes draft={draftWith({ layouts: ['title', 'bullets'] })} />);

  await expect(items(page)).toHaveCount(allowedLayouts(['title', 'bullets']).length);
  expect(await namesOf(page)).toEqual(allowedLayouts(['title', 'bullets']));
  await expect(page.locator('[data-layout-name="table"]')).toHaveCount(0);
});

test('draws a slide only once it nears the screen', async ({ mount, page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await mount(<EditorSlideTypes draft={draftWith({ layouts: [...LAYOUT_NAMES] })} />);

  await expect(items(page).first().getByTestId('slide-frame')).toHaveCount(1);
  await expect(items(page).last().getByTestId('slide-frame')).toHaveCount(0);
  await items(page).last().scrollIntoViewIfNeeded();
  await expect(items(page).last().getByTestId('slide-frame')).toHaveCount(1);
});

test("adds the draft's custom layouts, each read once", async ({ mount, page }) => {
  const requests = await stubTemplatesApi(page);
  const draft = draftWith({
    layouts: ['title'],
    customLayouts: [{ name: 'bar-chart', file: 'asset-1' }],
  });
  await mount(<EditorSlideTypes draft={draft} />);

  const own = page.locator('[data-layout-name="bar-chart"]');
  await own.scrollIntoViewIfNeeded();
  await expect(own.getByTestId('slide-frame')).toHaveCount(1);
  await expect(items(page).last()).toHaveAttribute('data-layout-name', 'bar-chart');
  expect(requests.map((request) => request.call)).toEqual(['layoutReview']);
});

test("redraws with the draft's look", async ({ mount, page }) => {
  const withRadius = (md: number) =>
    draftWith({
      shape: { ...templateEditor.manifest.shape, radius: { sm: md, md, lg: md, xl: md } },
    });
  const component = await mount(<EditorSlideTypes draft={withRadius(8)} />);
  const radius = () =>
    page
      .getByTestId('slide-frame')
      .first()
      .evaluate((el) => getComputedStyle(el).getPropertyValue('--sw-radius-md').trim());
  await expect.poll(radius).toBe('8px');

  await component.update(<EditorSlideTypes draft={withRadius(16)} />);
  await expect.poll(radius).toBe('16px');
});

test('says what the pictures are, with the layout names readable', async ({ mount, page }) => {
  await mount(<EditorSlideTypes draft={draftWith({ layouts: ['title'] })} />);

  await expect(page.getByRole('heading', { name: 'Slide types' })).toBeVisible();
  await expect(
    page.getByText('A sample slide for each layout this template allows'),
  ).toBeAttached();
  await expect(page.getByRole('listitem').filter({ hasText: 'title' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ship smaller' })).toHaveCount(0);
});
