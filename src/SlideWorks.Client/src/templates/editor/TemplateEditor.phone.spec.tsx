import { test, expect } from '@playwright/experimental-ct-react';
import { templateEditor } from '../../test-support/fixtures/templates';
import {
  PHONE,
  SIDEWAYS,
  SMALL_PHONE,
  expectNoSidewaysScroll,
  fontsLoaded,
} from '../../test-support/phone';
import { openRoute } from '../../test-support/phoneRoutes';
import { TEMPLATES_TEST_IDS } from '../testIds';

test.describe('on a phone', () => {
  test.use(PHONE);

  test('a phone writes out which template tabs have checks left', async ({ mount, page }) => {
    await openRoute(mount, page, `/templates/${templateEditor.id}/edit`, 360);
    const words = page.getByTestId('template-editor-tab-words');

    await expect(words.first()).toHaveText(/: (failed|to do)\./);
    await expect(words.first()).toBeVisible();
  });
});

test('the template editor marks the tabs whose checks are not passed', async ({ mount, page }) => {
  await openRoute(mount, page, `/templates/${templateEditor.id}/edit`, 1280);

  for (const tab of ['basics', 'fonts', 'logo-art', 'palette', 'layouts']) {
    const states = templateEditor.checklist
      .filter((row) => row.tab === tab)
      .map((row) => row.state);
    const worst = states.includes('fail') ? 'fail' : states.includes('todo') ? 'todo' : 'pass';
    await expect(
      page.locator(`#template-editor-tab-${tab}`).getByTestId('template-editor-tab-dot'),
    ).toHaveAttribute('data-state', worst);
  }
});

const TABLET = { hasTouch: true, viewport: { width: 820, height: 1180 } };

for (const [name, screen, text] of [
  ['360x740', PHONE, 100],
  ['320x568', SMALL_PHONE, 100],
  ['740x360', SIDEWAYS, 100],
  ['820x1180', TABLET, 100],
  ['360x740 at 200% text', PHONE, 200],
] as const) {
  test.describe(name, () => {
    test.use(screen);

    test(`the editor stacks and fits at ${name}`, async ({ mount, page }) => {
      await openRoute(mount, page, `/templates/${templateEditor.id}/edit`, screen.viewport.width);
      await page.setViewportSize(screen.viewport);
      // The test page's own address line is left out: at large text it is wider than a phone.
      await page.addStyleTag({
        content: `html { font-size: ${text}% } [data-testid="location"] { display: none }`,
      });
      await expect(page.getByText('This editor is easier to use on a computer.')).toBeVisible();
      await expect(page.getByTestId('slide-types')).toBeAttached();
      await expectNoSidewaysScroll(page);

      await page.getByRole('link', { name: 'Fix Font rights confirmed' }).tap();
      const panel = page.getByTestId(TEMPLATES_TEST_IDS.editorPanel);
      await expect(panel).toBeFocused();
      const header = (await page.locator('[data-app-header]').boundingBox())!;
      await expect
        .poll(async () => (await panel.boundingBox())!.y)
        .toBeGreaterThanOrEqual(header.y + header.height - 0.5);
      expect((await panel.boundingBox())!.y).toBeLessThan(screen.viewport.height / 2);
      await expectNoSidewaysScroll(page);
    });
  });
}

test.describe('the preview on a phone', () => {
  test.use(PHONE);

  test('TemplateEditor_OnAPhone_ShouldShowThePreviewWithTheFirstField', async ({ mount, page }) => {
    await openRoute(mount, page, `/templates/${templateEditor.id}/edit`, 360);
    await fontsLoaded(page);
    const tabs = page.getByTestId(TEMPLATES_TEST_IDS.editorTabs);
    const preview = page.getByTestId(TEMPLATES_TEST_IDS.preview);
    const panel = page.getByTestId(TEMPLATES_TEST_IDS.editorPanel);
    const slide = preview.getByTestId('look-preview-slide').first();
    const field = panel.locator('input, textarea, select').first();
    // As far down as the person has to scroll for the tabs to be at the top, under the app's header.
    await tabs.evaluate((element) => element.scrollIntoView());

    await expect(slide).toBeInViewport({ ratio: 1 });
    await expect(field).toBeInViewport({ ratio: 1 });
    const top = async (locator: typeof tabs) => (await locator.boundingBox())!.y;
    const note = page.getByText('This editor is easier to use on a computer.');
    const checklist = page.getByTestId(TEMPLATES_TEST_IDS.checklist);
    const order = [note, tabs, preview, panel, checklist];
    const tops = await Promise.all(order.map(top));
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    // The elements are in that order too, so the keyboard follows the screen.
    const after = await preview.evaluate(
      (element, id) =>
        element.compareDocumentPosition(document.querySelector(`[data-testid="${id}"]`)!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      TEMPLATES_TEST_IDS.editorPanel,
    );
    expect(after).toBeTruthy();
  });
});
