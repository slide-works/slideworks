import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { PREVIEW_TEST_IDS as IDS } from './testIds';
import { PreviewPageHarness } from './testing/PreviewPageHarness';
import { PREVIEW_ID, preview, slide, stubPreviewApi } from './testing/stubPreviewApi';

const at = { hooksConfig: { route: `/previews/${PREVIEW_ID}` } };

const ready = preview([
  slide(1, 'What shipped', 'drawn', { notes: 'Say what the numbers cover.' }),
  slide(2, 'Went out, held back', 'drawn', {
    notes: 'Refunds wait for the payment provider.',
    warnings: ['Text is close to the footer.'],
  }),
  slide(3, 'Known problems'),
  slide(4, 'Next release'),
]);
const drawing = preview(
  [
    slide(1, 'What shipped', 'drawn', { notes: 'Say what the numbers cover.' }),
    slide(2, 'Went out, held back'),
    slide(3, 'Known problems', 'drawing'),
    slide(4, 'Next release', 'waiting'),
  ],
  { state: 'drawing' },
);
const refused = preview([
  slide(1, 'What shipped'),
  slide(2, 'Went out, held back', 'drawn', { warnings: ['Text is close to the footer.'] }),
  slide(3, 'Known problems', 'refused', { error: 'rows: at most 8. This table has 14.' }),
  slide(4, 'Next release'),
]);

// A request of the test's own, answered by the stub: once it is back, any request the page made before it has been
// counted. Without this, "no further request" would pass before the request arrived.
const settled = (page: Page) => page.evaluate(() => fetch('/api/previews/settled').then(() => {}));
const summary = (page: Page) => page.getByTestId(IDS.summary);
const tiles = (page: Page) => page.getByTestId(IDS.slide);
const picturesLoaded = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => [...document.images].every((image) => image.naturalWidth > 0)))
    .toBe(true);
const scrollsSideways = (page: Page) =>
  page.evaluate(() => {
    const dialog = document.querySelector('dialog');
    return (
      document.documentElement.scrollWidth > window.innerWidth ||
      (dialog !== null && dialog.scrollWidth > dialog.clientWidth)
    );
  });

test('shows every slide with its notes and warnings', async ({ mount, page }) => {
  await stubPreviewApi(page, [ready]);
  await mount(<PreviewPageHarness />, at);

  await expect(page.getByRole('heading', { name: 'Release numbers' })).toBeVisible();
  await expect(summary(page)).toHaveText(
    'Template: Talk. Deleted tomorrow at 14:20, or at the next preview of this page.',
  );
  await expect(page.getByText('4 slides')).toBeVisible();
  await expect(page.getByText('Only you')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open the page' })).toHaveAttribute(
    'href',
    '/playbooks/pages/pg_K3m9QaV2xR8t',
  );
  await expect(tiles(page)).toHaveCount(4);
  await expect(tiles(page).nth(1)).toContainText('2 Went out, held back');
  await expect(tiles(page).nth(1)).toContainText('Text is close to the footer.');
  await picturesLoaded(page);

  await page.getByRole('button', { name: 'Open slide 2, Went out, held back' }).click();
  await expect(page.getByTestId(IDS.notes)).toContainText('Refunds wait for the payment provider.');
});

test('leaves out what a preview does not have', async ({ mount, page }) => {
  await stubPreviewApi(page, [preview([slide(1, 'Only one')], { pageId: null, template: null })]);
  await mount(<PreviewPageHarness />, at);

  await expect(summary(page)).toHaveText(
    'Deleted tomorrow at 14:20, or at the next preview of this page.',
  );
  await expect(page.getByText('1 slide', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open the page' })).toHaveCount(0);
});

test('fills in while the server draws, then stops asking', async ({ mount, page }) => {
  await page.clock.install();
  const { asked } = await stubPreviewApi(page, [drawing, ready]);
  await mount(<PreviewPageHarness />, at);

  await expect(summary(page)).toHaveText('Drawing slide 3 of 4. This page fills in by itself.');
  await expect(tiles(page).nth(2)).toContainText('Drawing');
  await expect(tiles(page).nth(3)).toContainText('Waiting to be drawn');
  await expect(page.getByTestId(IDS.openSlide)).toHaveCount(2);
  expect(asked).toHaveLength(1);

  await page.clock.runFor(2000);
  await expect(page.getByTestId(IDS.openSlide)).toHaveCount(4);
  await expect(summary(page)).toContainText('Template: Talk.');
  expect(asked).toHaveLength(2);

  await page.clock.runFor(10_000);
  await settled(page);
  expect(asked).toHaveLength(2);
});

test('asks once at a time and not after the page is gone', async ({ mount, page }) => {
  await page.clock.install();
  let release = () => {};
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { asked } = await stubPreviewApi(page, [drawing], hold);
  const component = await mount(<PreviewPageHarness />, at);
  await expect.poll(() => asked.length).toBe(1);

  await page.clock.runFor(10_000);
  await settled(page);
  expect(asked).toHaveLength(1);

  release();
  await expect(tiles(page)).toHaveCount(4);
  await component.unmount();
  await page.clock.runFor(10_000);
  await settled(page);
  expect(asked).toHaveLength(1);
});

test('opens a slide large, moves with the arrow keys and returns focus', async ({
  mount,
  page,
}) => {
  await stubPreviewApi(page, [refused]);
  await mount(<PreviewPageHarness />, at);
  const opener = page.getByRole('button', { name: 'Open slide 2, Went out, held back' });
  const dialog = page.getByRole('dialog');

  await opener.click();
  await expect(
    dialog.getByRole('heading', { name: 'Slide 2 · Went out, held back' }),
  ).toBeVisible();
  await expect(dialog.locator(':focus')).toHaveCount(1);
  // Slide 3 was refused, so the next one is slide 4.
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByRole('heading', { name: 'Slide 4 · Next release' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(dialog.getByRole('heading', { name: 'Slide 4 · Next release' })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await page.getByTestId(IDS.previous).click();
  await expect(dialog.getByRole('heading', { name: 'Slide 1 · What shipped' })).toBeVisible();
  // At the first slide the button keeps the focus, so the keys still work.
  await expect(page.getByTestId(IDS.previous)).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByTestId(IDS.previous)).toBeFocused();
  await page.getByTestId(IDS.next).click();
  await expect(
    dialog.getByRole('heading', { name: 'Slide 2 · Went out, held back' }),
  ).toBeVisible();

  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();

  await opener.click();
  await page.getByTestId(IDS.close).click();
  await expect(opener).toBeFocused();
});

test('keeps the large view open while a new drawing comes in', async ({ mount, page }) => {
  await page.clock.install();
  const again = preview(
    [slide(1, 'What shipped', 'waiting'), slide(2, 'Went out, held back', 'drawing')],
    { state: 'drawing' },
  );
  await stubPreviewApi(page, [drawing, again]);
  await mount(<PreviewPageHarness />, at);

  await page.getByRole('button', { name: 'Open slide 1, What shipped' }).click();
  await page.clock.runFor(2000);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Slide 1 · What shipped' })).toBeVisible();
  await expect(dialog).toContainText('Waiting to be drawn');

  await page.getByTestId(IDS.close).click();
  await expect(tiles(page).first()).toBeFocused();
});

test('says why a slide was refused', async ({ mount, page }) => {
  await stubPreviewApi(page, [refused]);
  await mount(<PreviewPageHarness />, at);

  await expect(page.getByText('1 slide not drawn')).toBeVisible();
  await expect(summary(page)).toHaveText('Your agent has been told what to fix.');
  await expect(tiles(page).nth(2)).toContainText('Not drawn');
  await expect(tiles(page).nth(2)).toContainText('rows: at most 8. This table has 14.');
  await expect(tiles(page).nth(2).getByRole('button')).toHaveCount(0);
});

test('says that the drawing stopped', async ({ mount, page }) => {
  const stopped = preview(
    [
      slide(1, 'What shipped'),
      slide(2, 'Went out, held back', 'failed', { error: 'Rendering failed: it took too long.' }),
      slide(3, 'Known problems', 'waiting'),
    ],
    { state: 'stopped' },
  );
  await stubPreviewApi(page, [stopped]);
  await mount(<PreviewPageHarness />, at);

  await expect(summary(page)).toHaveText(
    'Not all slides were drawn. Ask your agent to preview the page again.',
  );
  await expect(page.getByText('2 slides not drawn')).toBeVisible();
  await expect(tiles(page).nth(2)).toContainText('Not drawn');
  await expect(tiles(page).nth(2)).not.toContainText('Waiting');
});

test("says a preview isn't here", async ({ mount, page }) => {
  await stubPreviewApi(page, [404]);
  await mount(<PreviewPageHarness />, at);

  await expect(page.getByRole('heading', { name: "This preview isn't here" })).toBeVisible();
  await expect(page.getByTestId(IDS.gone)).toContainText(
    'Previews are deleted after a day, and only the person who made one can open it. Ask your agent to preview the page again.',
  );
  await expect(page.getByRole('link', { name: 'Go to Pages' })).toHaveAttribute(
    'href',
    '/playbooks/pages',
  );
});

test('keeps the slides when a refresh fails', async ({ mount, page }) => {
  await page.clock.install();
  const { asked } = await stubPreviewApi(page, [drawing, 500, drawing, 404]);
  await mount(<PreviewPageHarness />, at);
  await expect(tiles(page)).toHaveCount(4);
  const failed = page.getByText("Couldn't refresh. Trying again.");

  await page.clock.runFor(2000);
  await expect(failed).toBeVisible();
  await expect(tiles(page)).toHaveCount(4);

  await page.clock.runFor(2000);
  await expect(failed).toHaveCount(0);
  expect(asked).toHaveLength(3);

  // Deleted while it was open.
  await page.clock.runFor(2000);
  await expect(page.getByRole('heading', { name: "This preview isn't here" })).toBeVisible();
  await page.clock.runFor(10_000);
  await settled(page);
  expect(asked).toHaveLength(4);
});

const long = (length: number) =>
  'Quarterlyreleasenumbersforeverything'.repeat(200).slice(0, length);
const longNotes = 'Say what the numbers cover before you read them out. '.repeat(80).slice(0, 4000);
const hard = preview(
  [
    slide(1, long(90), 'drawn', { notes: longNotes, warnings: [long(120)] }),
    ...Array.from({ length: 59 }, (_, index) =>
      slide(index + 2, `Slide number ${index + 2}`, 'refused', { error: long(200) }),
    ),
  ],
  { pageName: long(80) },
);

test('fits a phone with long names, long notes and 60 slides', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await stubPreviewApi(page, [hard]);
  await mount(<PreviewPageHarness />, at);
  await expect(tiles(page)).toHaveCount(60);
  expect(await scrollsSideways(page)).toBe(false);

  await page.getByTestId(IDS.openSlide).click();
  await expect(page.getByTestId(IDS.notes)).toContainText(longNotes.trim());
  expect(await scrollsSideways(page)).toBe(false);
  await page
    .getByTestId(IDS.notes)
    .locator('p')
    .evaluate((notes) => notes.scrollIntoView(false));
  await expect(page.getByTestId(IDS.close)).toBeInViewport();
});

test('screenshot: preview ready', async ({ mount, page }) => {
  await stubPreviewApi(page, [ready]);
  await mount(<PreviewPageHarness />, at);
  await expect(tiles(page)).toHaveCount(4);
  await picturesLoaded(page);
  await expect(page).toHaveScreenshot('preview-ready.png', { fullPage: true });
});

test('screenshot: preview one slide refused', async ({ mount, page }) => {
  await stubPreviewApi(page, [refused]);
  await mount(<PreviewPageHarness />, at);
  await expect(tiles(page)).toHaveCount(4);
  await picturesLoaded(page);
  await expect(page).toHaveScreenshot('preview-refused.png', { fullPage: true });
});

test('screenshot: preview not here', async ({ mount, page }) => {
  await stubPreviewApi(page, [404]);
  await mount(<PreviewPageHarness />, at);
  await expect(page.getByTestId(IDS.gone)).toBeVisible();
  await expect(page).toHaveScreenshot('preview-gone.png');
});

test('screenshot: preview large view', async ({ mount, page }) => {
  await stubPreviewApi(page, [ready]);
  await mount(<PreviewPageHarness />, at);
  await page.getByRole('button', { name: 'Open slide 2, Went out, held back' }).click();
  await picturesLoaded(page);
  await expect(page).toHaveScreenshot('preview-large.png');
});

test('screenshot: preview on a phone', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await stubPreviewApi(page, [ready]);
  await mount(<PreviewPageHarness />, at);
  await expect(tiles(page)).toHaveCount(4);
  await picturesLoaded(page);
  await expect(page).toHaveScreenshot('preview-phone.png', { fullPage: true });
});

test('screenshot: preview hard data on a phone', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await stubPreviewApi(page, [{ ...hard, slides: hard.slides.slice(0, 2) }]);
  await mount(<PreviewPageHarness />, at);
  await expect(tiles(page)).toHaveCount(2);
  await picturesLoaded(page);
  await expect(page).toHaveScreenshot('preview-hard-phone.png', { fullPage: true });
  await page.getByTestId(IDS.openSlide).click();
  await expect(page.getByTestId(IDS.dialog)).toBeVisible();
  await expect(page).toHaveScreenshot('preview-hard-phone-large.png');
});
