import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { me } from '../test-support/fixtures/screens';
import { layoutReview, templateEditor } from '../test-support/fixtures/templates';
import { stubApi } from '../test-support/stubApi';
import { stubTemplateAssets } from '../test-support/stubTemplateAssets';
import { stubTemplatesApi } from '../test-support/stubTemplatesApi';
import { StandInReview } from './LayoutReviewPage.fixtures';
import { REVIEW_TEST_IDS, reviewRenderTestId } from './review/testIds';
import { TEMPLATES_TEST_IDS } from './testIds';
import type { LayoutReviewView } from './types';

const route = {
  hooksConfig: { route: `/templates/${templateEditor.id}/layouts/${layoutReview.name}` },
};
const approve = (page: Page) => page.getByRole('button', { name: 'Approve layout bar-chart' });
const check = (page: Page, key: string) =>
  page.getByTestId(REVIEW_TEST_IDS.checks).locator(`[data-check="${key}"]`);
const status = (page: Page) => page.getByTestId(REVIEW_TEST_IDS.status);
const withSurface = (surface: LayoutReviewView['surface']): LayoutReviewView => ({
  ...layoutReview,
  surface,
});

async function stub(page: Page, responses: Parameters<typeof stubTemplatesApi>[1] = {}) {
  await stubApi(page, { '/api/me': { json: me } });
  return stubTemplatesApi(page, responses);
}

test('shows sample and maximum renders', async ({ mount, page }) => {
  await stub(page);
  await mount(<AppRoutes />, route);

  await expect(page.getByRole('heading', { name: 'bar-chart', level: 1 })).toBeVisible();
  await expect(status(page)).toHaveText('Needs review');
  for (const render of ['sample', 'steps', 'maximum'] as const) {
    await expect(
      page.getByTestId(reviewRenderTestId(render)).getByTestId('custom-layout'),
    ).toBeVisible();
  }
  await expect(page.getByTestId(REVIEW_TEST_IDS.safeAreaBox)).toHaveCount(1);
  await expect(page.getByTestId(reviewRenderTestId('dark'))).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Slots' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Markup' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'CSS' })).toBeVisible();
  // The source panels are their own sections, not part of "Layout checks".
  for (const name of ['Layout checks', 'Slots', 'Markup', 'CSS']) {
    await expect(page.getByRole('heading', { name, level: 2 })).toBeVisible();
  }
});

test('the source reads as markup and CSS, without the server’s class prefix', async ({
  mount,
  page,
}) => {
  await stub(page);
  await mount(<AppRoutes />, route);

  const markup = page.getByRole('region', { name: 'Markup' });
  await expect(markup).toContainText('<div class="chart">');
  await expect(markup).toContainText('<div class="row" data-each="bars" data-step="each">');
  await expect(markup).toContainText('data-var="--v: share" data-variant="state"');
  await expect(page.getByRole('region', { name: 'CSS' })).toContainText('.chart {');
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.layoutReviewPage)).not.toContainText('cl-0a1b');
});

test('the checks say what was looked at, with a mark, and what to do next', async ({
  mount,
  page,
}) => {
  await stub(page, { layoutReview: { json: fitting } });
  await mount(<AppRoutes />, route);
  await expect(approve(page)).toBeEnabled();

  await expect(page.getByRole('heading', { name: 'Layout checks' })).toBeVisible();
  await expect(check(page, 'tokens')).toHaveText('✓Every colour and font is a token: Passed');
  await expect(check(page, 'approval')).toHaveText(
    '!Not approved yet: Not yetLook at the renders, then approve.',
  );
  await expect(
    page.getByText(
      'The dashed box is the safe area (x 120–1800, y 150–996). Any part of the layout outside it in this render blocks approval.',
    ),
  ).toBeVisible();
});

const labels = (page: Page) =>
  page.getByTestId(REVIEW_TEST_IDS.checks).getByRole('listitem').allTextContents();
const TOP = [
  '✓Markup uses allowed tags only: Passed',
  '✓Every colour and font is a token: Passed',
  '✓Every slot the markup names is declared, and every top-level slot is used: Passed',
];
const SAFE = '✓Stays inside the safe area with text and lists at their maximum: Passed';
const ON_LIGHT = '✓The sample passes contrast on light: Passed';
const ON_DARK = '✓The sample passes contrast on dark: Passed';
const WAITING = '!Not approved yet: Not yetLook at the renders, then approve.';

for (const { surface, drawn, contrast } of [
  { surface: 'light', drawn: 'Sample and maximum', contrast: [ON_LIGHT] },
  { surface: 'dark', drawn: 'Sample and maximum', contrast: [ON_DARK] },
  { surface: 'either', drawn: 'Sample, dark and maximum', contrast: [ON_LIGHT, ON_DARK] },
] as const) {
  test(`the checks of a layout whose surface is ${surface}`, async ({ mount, page }) => {
    await stub(page, { layoutReview: { json: withSurface(surface) } });
    await mount(<StandInReview overflow={[]} contrast={[]} />, route);
    await expect(approve(page)).toBeEnabled();

    expect(await labels(page)).toEqual([
      ...TOP,
      `✓${drawn} renders are drawn: Passed`,
      SAFE,
      ...contrast,
      WAITING,
    ]);
    await expect(page.getByTestId(reviewRenderTestId('dark'))).toHaveCount(
      surface === 'either' ? 1 : 0,
    );
  });
}

test('a dark-only layout’s findings are on dark, counted once', async ({ mount, page }) => {
  await stub(page, { layoutReview: { json: withSurface('dark') } });
  await mount(<StandInReview overflow={[]} contrast={['Quiet 3.2:1, needs 4.5']} />, route);

  await expect(page.getByText('1 text did not pass the contrast check')).toBeVisible();
  await expect(page.getByText('Contrast not passed on dark')).toBeVisible();
  await expect(page.getByText('Contrast not passed on light')).toHaveCount(0);
  await expect(check(page, 'contrast-dark')).toContainText('Failed');
  await expect(approve(page)).toBeDisabled();
});

test('a render that was not drawn gets no tick', async ({ mount, page }) => {
  const unknown: LayoutReviewView = {
    ...withSurface('either'),
    layout: { ...layoutReview.layout, name: 'other' },
  };
  await stub(page, { layoutReview: { json: unknown } });
  await mount(<AppRoutes />, route);
  await expect(check(page, 'drawn')).toContainText('Failed');

  for (const key of ['safe-area', 'contrast-light', 'contrast-dark']) {
    await expect(check(page, key)).toHaveText(
      /^!.*: Not yetNot measured: the render was not drawn\.$/,
    );
  }
  await expect(approve(page)).toBeDisabled();
});

test('only the maximum not drawn leaves the safe area unchecked', async ({ mount, page }) => {
  const broken: LayoutReviewView = {
    ...layoutReview,
    maximum: { ...layoutReview.maximum, headline: 5 },
  };
  await stub(page, { layoutReview: { json: broken } });
  await mount(<StandInReview overflow={[]} contrast={[]} />, route);

  await expect(check(page, 'drawn')).toContainText('Failed');
  await expect(check(page, 'safe-area')).toHaveText(
    /^!.*: Not yetNot measured: the render was not drawn\.$/,
  );
  await expect(check(page, 'contrast-light')).toContainText('Passed');
  await expect(approve(page)).toBeDisabled();
});

const SAFE_AREA_WORDS = /^The dashed box is the safe area/;
const NOT_DRAWN = /^These values are left out of the renders/;

test('names the set values that no render draws', async ({ mount, page }) => {
  const tone = { type: 'enum' as const, values: ['calm', 'loud', '<b>odd</b>'] };
  const withValues: LayoutReviewView = {
    ...layoutReview,
    layout: {
      ...layoutReview.layout,
      slots: { ...layoutReview.layout.slots, tone },
    },
    sample: { ...layoutReview.sample, tone: 'calm' },
    maximum: { ...layoutReview.maximum, tone: 'calm' },
  };
  await stub(page, { layoutReview: { json: withValues } });
  await mount(<AppRoutes />, route);

  await expect(page.getByText(NOT_DRAWN)).toHaveText(
    'These values are left out of the renders, so they are not checked. tone: loud, <b>odd</b>.',
  );
});

test('says nothing about set values when every one is drawn', async ({ mount, page }) => {
  const withValues: LayoutReviewView = {
    ...layoutReview,
    layout: {
      ...layoutReview.layout,
      slots: { ...layoutReview.layout.slots, tone: { type: 'enum', values: ['calm', 'loud'] } },
    },
    sample: { ...layoutReview.sample, tone: 'calm' },
    maximum: { ...layoutReview.maximum, tone: 'loud' },
  };
  await stub(page, { layoutReview: { json: withValues } });
  await mount(<AppRoutes />, route);

  await expect(page.getByText(SAFE_AREA_WORDS)).toBeVisible();
  await expect(page.getByText(NOT_DRAWN)).toHaveCount(0);
});

test('the Slots panel shows everything the slots file says', async ({ mount, page }) => {
  await stub(page);
  await mount(<AppRoutes />, route);

  const panel = page.getByRole('region', { name: 'Slots' });
  await expect(panel).toBeVisible();
  expect(JSON.parse((await panel.textContent()) ?? '')).toEqual({
    name: layoutReview.name,
    description: layoutReview.description,
    surface: 'light',
    steps: 'bars',
    slots: layoutReview.layout.slots,
  });
});

test('the steps render holds back what a click has not reached', async ({ mount, page }) => {
  await stub(page);
  await mount(<AppRoutes />, route);
  const hidden = (render: 'sample' | 'steps') =>
    page.getByTestId(reviewRenderTestId(render)).locator('[data-revealed="false"]');

  await expect(page.getByTestId(reviewRenderTestId('steps'))).toContainText('Meetings');
  await expect(hidden('steps')).toHaveCount(1);
  await expect(hidden('sample')).toHaveCount(0);
});

test('a layout with an image says the renders leave it out', async ({ mount, page }) => {
  const withImage: LayoutReviewView = {
    ...layoutReview,
    layout: {
      ...layoutReview.layout,
      slots: { ...layoutReview.layout.slots, photo: { type: 'image', optional: true } },
    },
  };
  await stub(page, { layoutReview: { json: withImage } });
  await mount(<AppRoutes />, route);

  await expect(
    page.getByText('Every slot but images at its maximum', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Images are left out of the renders, so they are not checked.'),
  ).toBeVisible();
});

test('approve is off while the maximum leaves the safe area', async ({ mount, page }) => {
  await stub(page);
  await mount(
    <StandInReview
      overflow={['bar at x 200–1850, y 300–400', 'note at x 90–400, y 900–950']}
      contrast={[]}
    />,
    route,
  );

  await expect(page.getByText('2 items leave the safe area')).toBeVisible();
  await expect(page.getByText('bar at x 200–1850, y 300–400')).toBeVisible();
  await expect(page.getByText('note at x 90–400, y 900–950')).toBeVisible();
  await expect(approve(page)).toBeDisabled();
});

test('approve is off while contrast is low', async ({ mount, page }) => {
  await stub(page);
  await mount(<StandInReview overflow={[]} contrast={['Quiet note 3.2:1, needs 4.5']} />, route);

  await expect(page.getByText('1 text did not pass the contrast check')).toBeVisible();
  await expect(page.getByText('Quiet note 3.2:1, needs 4.5')).toBeVisible();
  await expect(approve(page)).toBeDisabled();
});

// The contract's maximum is the server's worst case (every text slot filled to its limit with wide
// letters), which this sample layout does not fit: the real measurement must say so. A layout that
// fits passes: here its "maximum" is the sample's own content.
const fitting: LayoutReviewView = { ...layoutReview, maximum: layoutReview.sample };

test('the real measurement passes the sample layout', async ({ mount, page }) => {
  await stub(page, { layoutReview: { json: fitting } });
  await mount(<AppRoutes />, route);

  await expect(approve(page)).toBeEnabled();
  await expect(check(page, 'safe-area')).toContainText('Passed');
  await expect(check(page, 'contrast-light')).toContainText('Passed');
});

test('the real measurement flags a maximum that leaves the safe area', async ({ mount, page }) => {
  await stub(page);
  await mount(<AppRoutes />, route);

  await expect(page.getByText(/items? leaves? the safe area/)).toBeVisible();
  await expect(approve(page)).toBeDisabled();
});

test('approve sends the asset and the measured lists', async ({ mount, page }) => {
  const requests = await stub(page);
  await mount(<StandInReview overflow={[]} contrast={[]} />, route);

  await approve(page).click();
  await expect(status(page)).toHaveText('Needs review');
  await expect
    .poll(() => requests.filter(({ call }) => call === 'approveLayout'))
    .toEqual([
      {
        call: 'approveLayout',
        id: templateEditor.id,
        body: { asset: layoutReview.asset, overflow: [], contrast: [] },
      },
    ]);
});

// The approval body is the two measured lists, and the gate keeps any finding out of it: with a
// finding on either surface Approve is off and a forced click sends nothing, so findings never
// reach the server through a path that skips the gate.
test('findings keep approval off and nothing is sent', async ({ mount, page }) => {
  const requests = await stub(page, { layoutReview: { json: withSurface('either') } });
  await mount(
    <StandInReview
      overflow={['bar at x 200–1850, y 300–400']}
      contrast={['Quiet 3.2:1, needs 4.5']}
    />,
    route,
  );

  await expect(page.getByText('Contrast not passed on dark')).toBeVisible();
  await expect(approve(page)).toBeDisabled();
  await approve(page)
    .click({ force: true, timeout: 1000 })
    .catch(() => undefined);
  expect(requests.filter(({ call }) => call === 'approveLayout')).toEqual([]);
});

test('a render that shows the error state cannot be approved', async ({ mount, page }) => {
  const broken = { ...fitting, sample: { ...fitting.sample, headline: { not: 'text' } } };
  await stub(page, { layoutReview: { json: broken } });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('custom-layout-error').first()).toBeVisible();
  await expect(page.getByText(/render shows the layout's error state/)).toBeVisible();
  await expect(page.getByText(/renders? (was|were) not measured/)).toBeVisible();
  await expect(check(page, 'drawn')).toContainText('Failed');
  await expect(approve(page)).toBeDisabled();
});

test('a layout the template does not hold cannot be approved', async ({ mount, page }) => {
  const missing = { ...fitting, layout: { ...fitting.layout, name: 'other' } };
  await stub(page, { layoutReview: { json: missing } });
  await mount(<AppRoutes />, route);

  await expect(page.getByTestId('unknown-layout').first()).toBeVisible();
  await expect(page.getByText(/renders were not measured/)).toBeVisible();
  await expect(approve(page)).toBeDisabled();
});

test('approve turns the status to Approved and moves focus to it', async ({ mount, page }) => {
  const requests = await stub(page, {
    layoutReview: [{ json: layoutReview }, { json: { ...layoutReview, approved: true } }],
  });
  await mount(<StandInReview overflow={[]} contrast={[]} />, route);

  await approve(page).click();
  await expect(status(page)).toHaveText('Approved');
  await expect(status(page)).toBeFocused();
  await expect(approve(page)).toBeDisabled();
  // Approving answers 204, so the review was read again.
  expect(requests.filter(({ call }) => call === 'layoutReview')).toHaveLength(2);
});

test('a failed approval shows a message and keeps focus', async ({ mount, page }) => {
  await stub(page, { approveLayout: { status: 500 } });
  await mount(<StandInReview overflow={[]} contrast={[]} />, route);

  await approve(page).focus();
  await approve(page).click();
  await expect(page.getByText('Could not approve bar-chart. Try again.')).toBeVisible();
  await expect(approve(page)).toBeFocused();
  await expect(status(page)).toHaveText('Needs review');
});

test('a changed layout says to reload', async ({ mount, page }) => {
  await stub(page, {
    approveLayout: {
      status: 409,
      json: { error: 'layout_changed', message: 'The layout changed.' },
    },
  });
  await mount(<StandInReview overflow={[]} contrast={[]} />, route);

  await approve(page).click();
  await expect(
    page.getByText('This layout changed. Reload to review the new files.'),
  ).toBeVisible();
  await expect(approve(page)).toBeFocused();
});

test('a dark render shows only when the surface allows dark', async ({ mount, page }) => {
  await stub(page, { layoutReview: { json: withSurface('either') } });
  await mount(<AppRoutes />, route);
  await expect(
    page.getByTestId(reviewRenderTestId('dark')).getByTestId('custom-layout'),
  ).toBeVisible();
  await expect(check(page, 'contrast-dark')).toBeVisible();
});

// Chromium serialises a computed color-mix (--sw-chip on the dark surface) as color(srgb …): text
// on a chip must be measured, not reported as an unreadable colour.
test('the dark render of text on a chip measures and can be approved', async ({ mount, page }) => {
  const onChip: LayoutReviewView = {
    ...fitting,
    surface: 'either',
    layout: {
      ...fitting.layout,
      css: `${fitting.layout.css}\n.cl-0a1b2c3d-bar-chart__headline { background: var(--sw-chip); }`,
    },
  };
  await stub(page, { layoutReview: { json: onChip } });
  await mount(<AppRoutes />, route);

  await expect(check(page, 'contrast-dark')).toContainText('Passed');
  await expect(page.getByText(/could not be read/)).toHaveCount(0);
  await expect(approve(page)).toBeEnabled();
});

test('no dark render for a light layout', async ({ mount, page }) => {
  await stub(page);
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId(reviewRenderTestId('sample'))).toBeVisible();
  await expect(page.getByTestId(reviewRenderTestId('dark'))).toHaveCount(0);
  await expect(check(page, 'contrast-dark')).toHaveCount(0);
});

test('a layout that fails to load offers Retry', async ({ mount, page }) => {
  await stub(page, { layoutReview: [{ status: 500 }, { json: layoutReview }] });
  await mount(<AppRoutes />, route);

  await expect(page.getByText('Could not load this layout.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('heading', { name: 'bar-chart', level: 1 })).toBeVisible();
});

test('a layout that is not the caller’s is not found', async ({ mount, page }) => {
  await stub(page, { layoutReview: { status: 404 } });
  await mount(<AppRoutes />, route);

  await expect(
    page.getByText('This layout does not exist or is not yours to review.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.layoutReviewPage)).toBeVisible();
});

test('a failed re-read after a replacement offers Retry that measures again', async ({
  mount,
  page,
}) => {
  await stub(page, {
    layoutReview: [{ json: fitting }, { status: 500 }, { json: fitting }],
  });
  await stubTemplateAssets(page, templateEditor.id);
  await mount(<AppRoutes />, route);
  await expect(approve(page)).toBeEnabled();

  await page.getByTestId('layout-files').setInputFiles([
    { name: 'l.html', mimeType: 'text/html', buffer: Buffer.from('<div class="chart"></div>') },
    { name: 'l.css', mimeType: 'text/css', buffer: Buffer.from('.chart { color: red; }') },
    {
      name: 'l.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ name: 'bar-chart', surface: 'light', slots: {} })),
    },
  ]);
  await expect(page.getByText('Could not load this layout.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(approve(page)).toBeEnabled();
});

const replacementFiles = [
  { name: 'l.html', mimeType: 'text/html', buffer: Buffer.from('<div class="chart"></div>') },
  { name: 'l.css', mimeType: 'text/css', buffer: Buffer.from('.chart { color: red; }') },
  {
    name: 'l.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ name: 'bar-chart', surface: 'light', slots: {} })),
  },
];

// Assets are content-addressed: the same files give the same asset id, and the page must still
// measure and offer Approve.
test('replacing a layout with files that give the same asset keeps Approve available', async ({
  mount,
  page,
}) => {
  const requests = await stub(page, { layoutReview: { json: fitting } });
  await stubTemplateAssets(page, templateEditor.id);
  await mount(<AppRoutes />, route);
  await expect(approve(page)).toBeEnabled();

  await page.getByTestId('layout-files').setInputFiles(replacementFiles);
  await expect.poll(() => requests.filter(({ call }) => call === 'layoutReview').length).toBe(2);
  await expect(page.getByText('Measuring the layout…')).toHaveCount(0);
  await expect(approve(page)).toBeEnabled();
});

test('a failed re-read after approval offers Retry', async ({ mount, page }) => {
  await stub(page, { layoutReview: [{ json: fitting }, { status: 500 }, { json: fitting }] });
  await mount(<AppRoutes />, route);
  await expect(approve(page)).toBeEnabled();

  await approve(page).click();
  await expect(page.getByText('Could not load this layout.')).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(approve(page)).toBeEnabled();
});

test('screenshot: layout review, needs review', async ({ mount, page }) => {
  await stub(page, { layoutReview: { json: fitting } });
  await mount(<AppRoutes />, route);
  await expect(approve(page)).toBeEnabled();
  await expect(page).toHaveScreenshot('layout-review-needs-review.png', { fullPage: true });
});

test('on a phone at large text the page does not scroll sideways', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await stub(page, { layoutReview: { json: { ...fitting, surface: 'either' as const } } });
  await mount(<AppRoutes />, route);
  await page.addStyleTag({ content: 'html { font-size: 200%; }' });
  await expect(approve(page)).toBeVisible();

  // The page's own parts; the app's top bar is not this page's.
  const widest = await page
    .getByTestId(TEMPLATES_TEST_IDS.layoutReviewPage)
    .evaluate((section) =>
      Math.max(
        ...[section, ...section.querySelectorAll('*')]
          .filter((part) => !part.closest('[inert], pre'))
          .map((part) => part.getBoundingClientRect().right),
      ),
    );
  expect(widest).toBeLessThanOrEqual(360);
});

test('screenshot: layout review on a phone', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await stub(page, { layoutReview: { json: fitting } });
  await mount(<AppRoutes />, route);
  await expect(approve(page)).toBeEnabled();
  await expect(page).toHaveScreenshot('layout-review-phone.png', { fullPage: true });
});
