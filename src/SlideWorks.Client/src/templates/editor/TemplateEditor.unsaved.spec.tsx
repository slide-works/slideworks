import { test, expect, type ComponentFixtures } from '@playwright/experimental-ct-react';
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

type Mount = ComponentFixtures['mount'];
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

// Every save waits here until the test says how it went.
async function holdSaves(page: Page, responses: Parameters<typeof stub>[1] = {}) {
  const requests = await stub(page, responses);
  type How = 'lost' | 'refused' | 'saved' | 'stale';
  const sent: TemplateEditorView['manifest'][] = [];
  const answers: ((how: How) => void)[] = [];
  await page.route(`**/api/templates/${id}`, async (r) => {
    if (r.request().method() !== 'PUT') return r.fallback();
    const { manifest } = r.request().postDataJSON() as Pick<TemplateEditorView, 'manifest'>;
    const how = await new Promise<How>((resolve) => {
      sent.push(manifest);
      answers.push(resolve);
    });
    if (how === 'lost') return r.abort('connectionrefused');
    if (how === 'stale')
      return r.fulfill({
        status: 409,
        json: { error: 'stale_revision', message: 'Read it again.' },
      });
    if (how === 'refused')
      return r.fulfill({
        status: 400,
        json: { error: 'manifest_invalid', message: 'Refused by the server.', path: 'label' },
      });
    return r.fulfill({ json: { ...saved(templateEditor.revision + sent.length), manifest } });
  });
  const answer = async (nth: number, how: How) => {
    await expect.poll(() => sent.length).toBeGreaterThan(nth);
    answers[nth](how);
  };
  return { requests, sent, answer };
}

const { chrome, layouts, label } = templateEditor.manifest;
const tracker = (page: Page) => page.getByRole('checkbox', { name: 'Part tracker' });
const progress = (page: Page) => page.getByRole('checkbox', { name: 'Progress bar' });
const retryIn = (page: Page) => bar(page).getByRole('button', { name: 'Retry' });
const firstChip = (page: Page) =>
  page.getByTestId(TEMPLATES_TEST_IDS.editorPanel).locator('button[aria-pressed]').first();

test.describe('saves with no answer, on a phone', () => {
  test.use(PHONE);

  test('TemplateEditor_WhenReloadedAfterALostAnswer_ShouldDrawWhatWasSaved', async ({
    mount,
    page,
  }) => {
    const { answer } = await holdSaves(page);
    await mount(<AppRoutes />, route());
    await tracker(page).tap();
    await firstChip(page).tap();
    await answer(0, 'lost');
    await answer(1, 'stale');

    await bar(page).getByRole('button', { name: 'Reload' }).tap();
    await expect(state(page)).toHaveText('Saved');
    await page.getByTestId(editorTabButtonTestId('fonts')).tap();
    await page.getByTestId(editorTabButtonTestId('basics')).tap();

    await expect(tracker(page)).toBeChecked({ checked: chrome.tracker });
  });

  test('two changes that both got no answer are both sent by Retry', async ({ mount, page }) => {
    const { sent, answer } = await holdSaves(page);
    await mount(<AppRoutes />, route());
    await tracker(page).tap();
    await firstChip(page).tap();
    await answer(0, 'lost');
    await answer(1, 'lost');
    await expect(state(page)).toHaveText('Not saved');

    await retryIn(page).tap();
    await answer(2, 'saved');

    await expect(state(page)).toHaveText('Saved');
    expect(sent).toHaveLength(3);
    expect(sent[2].chrome.tracker).toBe(!chrome.tracker);
    expect(sent[2].layouts).not.toEqual(layouts);
  });

  test('the same key twice with no answer: Retry sends the newer value', async ({
    mount,
    page,
  }) => {
    const { sent, answer } = await holdSaves(page);
    await mount(<AppRoutes />, route());
    await tracker(page).tap();
    await progress(page).tap();
    await answer(0, 'lost');
    await answer(1, 'lost');
    await expect(state(page)).toHaveText('Not saved');

    await retryIn(page).tap();
    await answer(2, 'saved');

    await expect(state(page)).toHaveText('Saved');
    expect(sent[2].chrome).toEqual({
      ...chrome,
      tracker: !chrome.tracker,
      progress: !chrome.progress,
    });
  });

  test('a change with no answer stays unsaved when the next one saves', async ({ mount, page }) => {
    const { sent, answer } = await holdSaves(page);
    await mount(<AppRoutes />, route());
    await tracker(page).tap();
    await firstChip(page).tap();
    await answer(0, 'lost');
    await answer(1, 'saved');

    await expect(bar(page)).toContainText('Could not save.');
    await expect(state(page)).toHaveText('Not saved');
    await expect(tracker(page)).toBeChecked({ checked: !chrome.tracker });
    // Built before the failure, so without the tick.
    expect(sent[1].chrome).toEqual(chrome);

    await retryIn(page).tap();
    await answer(2, 'saved');

    await expect(state(page)).toHaveText('Saved');
    expect(sent[2].chrome.tracker).toBe(!chrome.tracker);
    expect(sent[2].layouts).toEqual(sent[1].layouts);
  });

  test('an old value is not sent again once a newer one is saved', async ({ mount, page }) => {
    const { sent, answer } = await holdSaves(page);
    await mount(<AppRoutes />, route());
    await tracker(page).tap();
    await tracker(page).tap();
    await answer(0, 'lost');
    await answer(1, 'saved');

    await expect(state(page)).toHaveText('Saved');
    await expect(bar(page)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(tracker(page)).toBeChecked({ checked: chrome.tracker });
    expect(sent).toHaveLength(2);
    expect(sent[1].chrome).toEqual(chrome);
  });

  // The tick gets no answer while a name waits behind it, which the server then refuses.
  async function lostTickThenRefusedName(mount: Mount, page: Page) {
    const saves = await holdSaves(page);
    await mount(<AppRoutes />, route());
    await tracker(page).tap();
    const name = page.getByLabel('Name', { exact: true });
    await name.fill('Refused name');
    await name.blur();
    await saves.answer(0, 'lost');
    await saves.answer(1, 'refused');
    await expect.poll(() => saves.sent.length).toBe(3);
    expect(saves.sent[2].chrome.tracker).toBe(!chrome.tracker);
    expect(saves.sent[2].label).toBe(label);
    return saves;
  }

  test('a tick is sent again on its own when the name behind it is refused', async ({
    mount,
    page,
  }) => {
    const { sent, answer } = await lostTickThenRefusedName(mount, page);
    await answer(2, 'saved');

    await expect(state(page)).toHaveText('Not saved');
    await expect(page.getByTestId(TEMPLATES_TEST_IDS.editorSaveError)).toContainText('Refused');
    await expect(tracker(page)).toBeChecked({ checked: !chrome.tracker });
    await settle(page);
    expect(sent).toHaveLength(3);
  });

  test('a tick that is refused on its own too is dropped, once', async ({ mount, page }) => {
    const { sent, answer } = await lostTickThenRefusedName(mount, page);
    await answer(2, 'refused');

    await expect(tracker(page)).toBeChecked({ checked: chrome.tracker });
    await expect(page.getByTestId(TEMPLATES_TEST_IDS.editorSaveError)).toContainText('Refused');
    await settle(page);
    expect(sent).toHaveLength(3);
  });

  test('a tick sent again that gets no answer is kept for Retry', async ({ mount, page }) => {
    const { sent, answer } = await lostTickThenRefusedName(mount, page);
    await answer(2, 'lost');

    await expect(bar(page)).toContainText('Could not save.');
    await expect(tracker(page)).toBeChecked({ checked: !chrome.tracker });

    await retryIn(page).tap();
    await answer(3, 'saved');

    await expect(bar(page)).toHaveCount(0);
    await expect(tracker(page)).toBeChecked({ checked: !chrome.tracker });
    expect(sent[3].chrome.tracker).toBe(!chrome.tracker);
    expect(sent[3].label).toBe(label);
  });

  test('a discard is not followed by a lost tick sent again', async ({ mount, page }) => {
    const { requests, sent, answer } = await holdSaves(page, {
      get: { json: { ...templateEditor, draftWaiting: true } },
    });
    await mount(<AppRoutes />, route());
    await tracker(page).tap();
    const name = page.getByLabel('Name', { exact: true });
    await name.fill('Refused name');
    await name.blur();
    await answer(0, 'lost');
    await expect.poll(() => sent.length).toBe(2);

    await page.getByRole('button', { name: 'Discard draft' }).tap();
    await page.getByRole('dialog').getByRole('button', { name: 'Discard draft' }).tap();
    await answer(1, 'refused');

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await settle(page);
    expect(sent).toHaveLength(2);
    expect(requests.filter(({ call }) => call === 'discardDraft')).toHaveLength(1);
    await expect(state(page)).toHaveText('Saved');
  });

  test('a newer tick keeps its value when an older one gets no answer and Retry saves', async ({
    mount,
    page,
  }) => {
    const { sent, answer } = await holdSaves(page);
    await mount(<AppRoutes />, route());
    await firstChip(page).tap();
    await answer(0, 'lost');
    await tracker(page).tap();
    await retryIn(page).tap();
    await progress(page).tap();

    await answer(1, 'lost');
    await answer(2, 'saved');
    await expect.poll(() => sent.length).toBe(4);
    await settle(page);

    await expect(progress(page)).toBeChecked({ checked: !chrome.progress });
    await expect(tracker(page)).toBeChecked({ checked: !chrome.tracker });
    expect(sent[3].chrome).toEqual({
      ...chrome,
      tracker: !chrome.tracker,
      progress: !chrome.progress,
    });
    await answer(3, 'saved');
    await expect(state(page)).toHaveText('Saved');
  });

  test('a refusal of a name typed on since goes once the saved name is back', async ({
    mount,
    page,
  }) => {
    const { sent, answer } = await holdSaves(page);
    await mount(<AppRoutes />, route());
    await tracker(page).tap();
    const name = page.getByLabel('Name', { exact: true });
    await name.fill('Refused name');
    await name.blur();
    await answer(0, 'lost');
    await expect.poll(() => sent.length).toBe(2);
    await name.fill('Refused name, typed on');
    await answer(1, 'refused');
    await answer(2, 'saved');

    await name.fill(label);
    await name.blur();

    await expect(state(page)).toHaveText('Saved');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await settle(page);
    expect(sent).toHaveLength(3);
    expect(sent[2].chrome.tracker).toBe(!chrome.tracker);
    expect(sent[2].label).toBe(label);
  });

  test('a Retry refused for the name still saves the tick', async ({ mount, page }) => {
    const { sent, answer } = await holdSaves(page);
    await mount(<AppRoutes />, route());
    await tracker(page).tap();
    const name = page.getByLabel('Name', { exact: true });
    await name.fill('Refused name');
    await name.blur();
    await answer(0, 'lost');
    await answer(1, 'lost');

    await retryIn(page).tap();
    await answer(2, 'refused');
    await answer(3, 'saved');

    await expect(state(page)).toHaveText('Not saved');
    await expect(tracker(page)).toBeChecked({ checked: !chrome.tracker });
    await settle(page);
    expect(sent).toHaveLength(4);
    expect(sent[3].chrome.tracker).toBe(!chrome.tracker);
    expect(sent[3].label).toBe(label);
  });

  const nameBox = (page: Page) => page.getByLabel('Name', { exact: true });
  const purposeBox = (page: Page) => page.getByLabel('What it is for');

  // The name the server refuses gets no answer, so the next change carries it.
  async function lostNameThen(mount: Mount, page: Page, next: () => Promise<unknown>) {
    const saves = await holdSaves(page);
    await mount(<AppRoutes />, route());
    await nameBox(page).fill('Refused name');
    await nameBox(page).blur();
    await saves.answer(0, 'lost');
    await expect(state(page)).toHaveText('Not saved');
    await next();
    await saves.answer(1, 'refused');
    await expect.poll(() => saves.sent.length).toBe(3);
    expect(saves.sent[1].label).toBe('Refused name');
    expect(saves.sent[2].label).toBe(label);
    return saves;
  }

  async function correctName(page: Page, saves: Awaited<ReturnType<typeof holdSaves>>) {
    await saves.answer(2, 'saved');
    await expect(state(page)).toHaveText('Not saved');
    await nameBox(page).fill('Good name');
    await nameBox(page).blur();
    await saves.answer(3, 'saved');
    await expect(state(page)).toHaveText('Saved');
    expect(saves.sent[3].label).toBe('Good name');
  }

  test('text typed after a lost refused name is still sent', async ({ mount, page }) => {
    const saves = await lostNameThen(mount, page, async () => {
      await purposeBox(page).fill('A new purpose');
      await purposeBox(page).blur();
    });
    expect(saves.sent[2].purpose).toBe('A new purpose');
    await correctName(page, saves);
    expect(saves.sent[3].purpose).toBe('A new purpose');
  });

  test('a chip tapped after a lost refused name is still sent', async ({ mount, page }) => {
    const saves = await lostNameThen(mount, page, () => firstChip(page).tap());
    expect(saves.sent[2].layouts).not.toEqual(layouts);
    expect(saves.sent[2].layouts).toEqual(saves.sent[1].layouts);
    await correctName(page, saves);
    expect(saves.sent[3].layouts).toEqual(saves.sent[1].layouts);
  });

  test('a tab drawn again keeps a tick with no answer', async ({ mount, page }) => {
    const { sent, answer } = await holdSaves(page);
    await mount(<AppRoutes />, route());
    await tracker(page).tap();
    await answer(0, 'lost');
    await expect(state(page)).toHaveText('Not saved');

    await page.getByTestId(editorTabButtonTestId('fonts')).tap();
    await page.getByTestId(editorTabButtonTestId('basics')).tap();
    await expect(tracker(page)).toBeChecked({ checked: !chrome.tracker });
    await progress(page).tap();
    await answer(1, 'saved');

    await expect(state(page)).toHaveText('Saved');
    expect(sent[1].chrome).toEqual({
      ...chrome,
      tracker: !chrome.tracker,
      progress: !chrome.progress,
    });
    await expect(tracker(page)).toBeChecked({ checked: !chrome.tracker });
  });

  test('a Discard that fails leaves a lost tick with its Retry', async ({ mount, page }) => {
    const { sent, answer } = await holdSaves(page, {
      get: { json: { ...templateEditor, draftWaiting: true } },
      discardDraft: { status: 500, json: { error: 'failed', message: 'Something broke.' } },
    });
    await mount(<AppRoutes />, route());
    await tracker(page).tap();
    await nameBox(page).fill('Refused name');
    await nameBox(page).blur();
    await answer(0, 'lost');
    await expect.poll(() => sent.length).toBe(2);

    await page.getByRole('button', { name: 'Discard draft' }).tap();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Discard draft' }).tap();
    await answer(1, 'refused');
    await expect(dialog.getByRole('alert')).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).tap();

    await retryIn(page).tap();
    await answer(2, 'saved');

    await expect(bar(page)).toHaveCount(0);
    expect(sent[2].chrome.tracker).toBe(!chrome.tracker);
    expect(sent[2].label).toBe(label);
    await expect(tracker(page)).toBeChecked({ checked: !chrome.tracker });
  });

  test('a Retry that fails again shows it is saving, then says it failed again', async ({
    mount,
    page,
  }) => {
    const { sent, answer } = await holdSaves(page);
    await mount(<AppRoutes />, route());
    await tracker(page).tap();
    await answer(0, 'lost');
    const retry = retryIn(page);
    await retry.focus();

    await page.keyboard.press('Enter');

    await expect(bar(page)).toContainText('Trying again…');
    await expect(retry).toBeEnabled();
    await expect(retry).toBeFocused();
    await answer(1, 'lost');
    await expect(bar(page)).toContainText('Could not save.');
    await expect(retry).toBeFocused();
    expect(sent).toHaveLength(2);
    expect(sent[1].chrome.tracker).toBe(!chrome.tracker);
  });

  test('typed text is announced once, by the header', async ({ mount, page }) => {
    const requests = await stub(page);
    await mount(<AppRoutes />, route());
    await page.getByLabel('Name', { exact: true }).fill('Half a name');

    await expect(state(page)).toHaveText('Not saved yet');
    await expect(bar(page)).toHaveAttribute('aria-live', 'off');
    expect(savesOf(requests)).toHaveLength(0);
  });
});

test('TemplateEditor_WhenARetryFailsAgain_ShouldAnnounceItAgain', async ({ mount, page }) => {
  const { sent, answer } = await holdSaves(page);
  await mount(<AppRoutes />, route());
  await tracker(page).click();
  await answer(0, 'lost');
  const alert = page.getByTestId(TEMPLATES_TEST_IDS.editorSaveError);
  const said = await alert.locator('p').elementHandle();

  await alert.getByRole('button', { name: 'Retry' }).click();
  await answer(1, 'lost');

  // A new node inside the alert is what is read out.
  await expect.poll(() => said!.evaluate((node) => node.isConnected)).toBe(false);
  await expect(alert).toContainText('Could not save.');
  expect(sent).toHaveLength(2);
  expect(sent[1].chrome.tracker).toBe(!chrome.tracker);
});
