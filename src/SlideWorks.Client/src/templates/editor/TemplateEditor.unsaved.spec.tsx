import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { me } from '../../test-support/fixtures/screens';
import { templateEditor } from '../../test-support/fixtures/templates';
import { gate, settle } from '../../test-support/gate';
import { GoTo } from '../../test-support/GoTo';
import { HistoryButtons } from '../../test-support/HistoryButtons';
import { LocationProbe } from '../../test-support/LocationProbe';
import { PHONE, expectTouchSize, fontsLoaded } from '../../test-support/phone';
import { stubApi } from '../../test-support/stubApi';
import { stubTemplatesApi } from '../../test-support/stubTemplatesApi';
import { TEMPLATES_TEST_IDS, editorTabButtonTestId } from '../testIds';
import type { TemplateEditorView } from '../types';

const id = templateEditor.id;
const path = `/templates/${id}/edit`;
const route = (tab = 'basics') => ({ hooksConfig: { route: `${path}?tab=${tab}` } });
const saved = (revision = templateEditor.revision + 1): TemplateEditorView => ({
  ...templateEditor,
  revision,
});

async function stub(page: Page, responses: Parameters<typeof stubTemplatesApi>[1] = {}) {
  await stubApi(page, { '/api/me': { json: me } });
  return stubTemplatesApi(page, responses);
}

const state = (page: Page) => page.getByTestId('template-editor-save-state');
const bar = (page: Page) => page.getByTestId('unsaved-bar');
const question = (page: Page) => page.getByRole('dialog', { name: 'Leave without saving?' });
const location = (page: Page) => page.getByTestId('location');
const savesOf = (requests: Awaited<ReturnType<typeof stub>>) =>
  requests.filter(({ call }) => call === 'save');
// Whether the browser would be told to ask before a reload or a close.
const browserAsks = (page: Page) =>
  page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));

// The whole app, with history to go back through.
const app = (
  <GoTo>
    <HistoryButtons />
    <LocationProbe>
      <AppRoutes />
    </LocationProbe>
  </GoTo>
);
const inApp = { hooksConfig: { route: '/templates' } };

async function openInApp(page: Page) {
  await page.getByTestId('goto-path').fill(path);
  await page.getByTestId('goto').click();
  await expect(
    page.getByTestId(TEMPLATES_TEST_IDS.editor).getByRole('heading', { level: 1 }),
  ).toBeVisible();
}

// The browser's Back: unlike a press on a button on the page, it leaves the focus in the box.
const pressBack = (page: Page) => page.getByTestId('history-back').dispatchEvent('click');

for (const { tab, label, typed } of [
  { tab: 'basics', label: 'Name', typed: 'Half a name' },
  { tab: 'fonts', label: 'Heading family', typed: 'Half a family' },
  { tab: 'palette', label: 'Accent', typed: '#12' },
]) {
  test.describe(tab, () => {
    test('TemplateEditor_WhileTyping_ShouldSayNotSavedYet', async ({ mount, page }) => {
      const requests = await stub(page);
      await mount(<AppRoutes />, route(tab));
      await expect(state(page)).toHaveText('Saved');
      expect(await browserAsks(page)).toBe(false);

      await page.getByLabel(label, { exact: true }).fill(typed);

      await expect(state(page)).toHaveText('Not saved yet');
      expect(await browserAsks(page)).toBe(true);
      // The bar is for screens below 1024 px.
      await expect(bar(page)).toBeHidden();
      expect(savesOf(requests)).toHaveLength(0);
    });
  });
}

test('TemplateEditor_WhenBackIsPressedWhileTyping_ShouldAsk', async ({ mount, page }) => {
  const requests = await stub(page);
  await mount(app, inApp);
  await openInApp(page);
  const name = page.getByLabel('Name', { exact: true });
  await name.fill('Half a name');

  await pressBack(page);
  await expect(question(page)).toContainText("Your changes to this template aren't saved.");
  await settle(page);
  await expect(question(page)).toBeVisible();
  await question(page).getByRole('button', { name: 'Stay' }).click();

  await expect(name).toHaveValue('Half a name');
  await expect(name).toBeFocused();
  await expect(location(page)).toHaveText(path);
  expect(savesOf(requests)).toHaveLength(0);

  await pressBack(page);
  await question(page).getByRole('button', { name: 'Leave without saving' }).click();

  await expect(location(page)).toHaveText('/templates');
  await settle(page);
  expect(savesOf(requests)).toHaveLength(0);
});

test('TemplateEditor_AfterASaveFails_ShouldAskBeforeLeaving', async ({ mount, page }) => {
  await stub(page, { save: 'network-down' });
  await mount(app, inApp);
  await openInApp(page);
  const name = page.getByLabel('Name', { exact: true });
  await name.fill('Typed offline');
  await name.blur();
  await expect(state(page)).toHaveText('Not saved');

  await page.getByRole('link', { name: 'Templates', exact: true }).click();

  await expect(question(page)).toBeVisible();
  await expect(location(page)).toHaveText(path);
});

test.describe('by touch', () => {
  test.use({ hasTouch: true });

  test('TemplateEditor_WhenALinkIsTappedWhileTyping_ShouldSaveAndLeave', async ({
    mount,
    page,
  }) => {
    const requests = await stub(page);
    await mount(app, inApp);
    await openInApp(page);
    await page.getByLabel('Name', { exact: true }).fill('A new name');
    await expect(state(page)).toHaveText('Not saved yet');

    await page.getByRole('link', { name: 'Templates', exact: true }).tap();

    await expect(location(page)).toHaveText('/templates');
    await expect(question(page)).toHaveCount(0);
    await expect.poll(() => savesOf(requests).length).toBe(1);
    expect(savesOf(requests)[0].body).toMatchObject({ manifest: { label: 'A new name' } });
  });
});

test('TemplateEditor_WhenAnAnswerArrivesAfterTheNextEdit_ShouldStillSayNotSavedYet', async ({
  mount,
  page,
}) => {
  await stub(page);
  const held = gate();
  await page.route(`**/api/templates/${id}`, async (r) => {
    if (r.request().method() !== 'PUT') return r.fallback();
    const { manifest } = r.request().postDataJSON() as Pick<TemplateEditorView, 'manifest'>;
    await held.opened;
    return r.fulfill({ json: { ...saved(), manifest } });
  });
  await mount(<AppRoutes />, route());
  const name = page.getByLabel('Name', { exact: true });
  await name.fill('First');
  await name.blur();
  await expect(state(page)).toHaveText('Saving…');

  await name.fill('Second');
  held.release();

  await expect(state(page)).toHaveText('Not saved yet');
  await settle(page);
  await expect(state(page)).toHaveText('Not saved yet');
  await expect(name).toHaveValue('Second');
});

for (const { tab, label } of [
  { tab: 'basics', label: 'Name' },
  { tab: 'fonts', label: 'Heading family' },
]) {
  // The old value put back before the new one is answered has not been sent.
  test(`a ${tab} value typed back while its change is out is not yet saved`, async ({
    mount,
    page,
  }) => {
    await stub(page);
    const held = gate();
    await page.route(`**/api/templates/${id}`, async (r) => {
      if (r.request().method() !== 'PUT') return r.fallback();
      await held.opened;
      return r.fulfill({ json: saved() });
    });
    await mount(<AppRoutes />, route(tab));
    const input = page.getByLabel(label, { exact: true });
    const before = await input.inputValue();
    await input.fill('First');
    await input.blur();
    await input.fill(before);

    // "Saving…" comes first in the header; the browser's question shows that the box counts.
    await expect(state(page)).toHaveText('Saving…');
    await page.setViewportSize({ width: 900, height: 700 });
    await expect(bar(page)).toContainText('Not saved yet');
    held.release();
  });
}

test('TemplateEditor_WhenTheTabChanges_ShouldNotAsk', async ({ mount, page }) => {
  const requests = await stub(page);
  await mount(<AppRoutes />, route());
  await page.getByLabel('Name', { exact: true }).fill('Half a name');
  await expect(state(page)).toHaveText('Not saved yet');

  // Without moving the focus first, as Back and Forward between tabs do: the tab drops what was typed.
  await page.getByTestId(editorTabButtonTestId('fonts')).dispatchEvent('click');

  await expect(page.getByLabel('Heading family')).toBeVisible();
  await expect(question(page)).toHaveCount(0);
  await expect(state(page)).toHaveText('Saved');
  expect(await browserAsks(page)).toBe(false);
  expect(savesOf(requests)).toHaveLength(0);
});

test('TemplateEditor_WhenTheServerRefusesAValue_ShouldSayNotSaved', async ({ mount, page }) => {
  await stub(page, {
    save: {
      status: 400,
      json: { error: 'manifest_invalid', message: 'label: too long', path: 'label' },
    },
  });
  await mount(app, inApp);
  await openInApp(page);
  await page.setViewportSize({ width: 900, height: 700 });
  const name = page.getByLabel('Name', { exact: true });
  await name.fill('A name far too long');
  await name.blur();

  await expect(state(page)).toHaveText('Not saved');
  // The refusal keeps its place under the header: it is not a failed save, and the box is not being typed in.
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.editorSaveError)).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  await pressBack(page);
  await expect(question(page)).toBeVisible();
});

test.describe('on a phone', () => {
  test.use(PHONE);

  test('the bar says that typed text is not saved yet, and has no button', async ({
    mount,
    page,
  }) => {
    await stub(page);
    await mount(<AppRoutes />, route());
    await page.getByLabel('Name', { exact: true }).fill('Half a name');

    await expect(bar(page)).toHaveText('Not saved yet');
    await expect(bar(page)).toHaveAttribute('role', 'status');
    await expect(bar(page).getByRole('button')).toHaveCount(0);
  });

  test('TemplateEditor_WhenASaveFailsOnAPhone_ShouldSaySoWithRetryInView', async ({
    mount,
    page,
  }) => {
    const kept = {
      ...saved(),
      manifest: { ...templateEditor.manifest, purpose: 'Typed offline' },
    };
    const requests = await stub(page, { save: ['network-down', { json: kept }] });
    await mount(<AppRoutes />, route());
    await fontsLoaded(page);
    const purpose = page.getByLabel('What it is for');
    await purpose.fill('Typed offline');
    await purpose.blur();

    const retry = bar(page).getByRole('button', { name: 'Retry' });
    await expect(bar(page)).toContainText('Could not save. Your change is still here.');
    await expect(retry).toBeInViewport({ ratio: 1 });
    await expectTouchSize(retry);
    // Said once: the panel under the header gives way to the bar.
    await expect(page.getByRole('alert')).toHaveCount(1);
    await expect(page.getByTestId(TEMPLATES_TEST_IDS.editorSaveError)).toBeHidden();

    await retry.tap();

    await expect(bar(page)).toHaveCount(0);
    await expect(state(page)).toHaveText('Saved');
    expect(savesOf(requests)).toHaveLength(2);
  });

  test('Retry after more typing sends what is in the box now', async ({ mount, page }) => {
    const manifest = { ...templateEditor.manifest, label: 'Second' };
    const requests = await stub(page, {
      save: ['network-down', { json: { ...saved(), manifest } }],
    });
    const held = gate();
    let first = true;
    await page.route(`**/api/templates/${id}`, async (r) => {
      if (r.request().method() !== 'PUT' || !first) return r.fallback();
      first = false;
      await held.opened;
      return r.fallback();
    });
    await mount(<AppRoutes />, route());
    const name = page.getByLabel('Name', { exact: true });
    await name.fill('First');
    await name.blur();
    await name.fill('Second');
    held.release();
    await expect(bar(page)).toContainText('Could not save.');

    await bar(page).getByRole('button', { name: 'Retry' }).tap();

    await expect(bar(page)).toHaveCount(0);
    await settle(page);
    expect(savesOf(requests).at(-1)?.body).toMatchObject({ manifest: { label: 'Second' } });
    await expect(state(page)).toHaveText('Saved');
  });

  test('a stale save offers Reload in the bar', async ({ mount, page }) => {
    await stub(page, {
      save: { status: 409, json: { error: 'stale_revision', message: 'Read it again.' } },
    });
    await mount(<AppRoutes />, route());
    await page.getByRole('checkbox', { name: 'Part tracker' }).tap();

    await expect(bar(page)).toContainText('Someone else changed this template.');
    await expect(page.getByRole('alert')).toHaveCount(1);
    await bar(page).getByRole('button', { name: 'Reload' }).tap();
    await expect(bar(page)).toHaveCount(0);
  });

  test('ticks, shapes and layout chips on Basics are big enough to tap', async ({
    mount,
    page,
  }) => {
    await stub(page);
    await mount(<AppRoutes />, route());
    await fontsLoaded(page);
    const basics = page.getByTestId(TEMPLATES_TEST_IDS.editorPanel);
    const rows = basics.locator(
      'label:has(input[type="checkbox"]), label:has(input[type="radio"])',
    );
    const chips = basics.locator('button[aria-pressed]');

    await expect(rows.first()).toBeVisible();
    for (const target of [...(await rows.all()), ...(await chips.all())]) {
      await expectTouchSize(target);
    }
  });
});
