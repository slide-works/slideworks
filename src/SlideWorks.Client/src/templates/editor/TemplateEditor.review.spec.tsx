import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { me } from '../../test-support/fixtures/screens';
import { layoutReview, templateEditor } from '../../test-support/fixtures/templates';
import { gate, settle } from '../../test-support/gate';
import { stubApi } from '../../test-support/stubApi';
import { stubTemplateAssets } from '../../test-support/stubTemplateAssets';
import { stubTemplatesApi } from '../../test-support/stubTemplatesApi';
import { TEMPLATES_TEST_IDS } from '../testIds';
import type { TemplateEditorView } from '../types';

// Review findings on SW-1857: what the editor does around a save, a publish and a discard.
const id = templateEditor.id;
const ready: TemplateEditorView = { ...templateEditor, canPublish: true, checklist: [] };

const open = async (
  page: Page,
  responses: Parameters<typeof stubTemplatesApi>[1],
): Promise<Awaited<ReturnType<typeof stubTemplatesApi>>> => {
  await stubApi(page, { '/api/me': { json: me } });
  return stubTemplatesApi(page, responses);
};
const route = (tab = 'basics') => ({ hooksConfig: { route: `/templates/${id}/edit?tab=${tab}` } });

test('a refused publish scrolls to its reason once', async ({ mount, page }) => {
  const requests = await open(page, {
    get: { json: ready },
    publish: { status: 400, json: { error: 'rights_not_confirmed', message: 'Not confirmed.' } },
    save: { json: { ...ready, revision: ready.revision + 1 } },
  });
  await page.evaluate(() => {
    const counted = window as unknown as { scrolls: number };
    counted.scrolls = 0;
    Element.prototype.scrollIntoView = () => {
      counted.scrolls += 1;
    };
  });
  const scrolls = () => page.evaluate(() => (window as unknown as { scrolls: number }).scrolls);
  await mount(<AppRoutes />, route());

  await page.getByTestId(TEMPLATES_TEST_IDS.publish).click();
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.checklist).getByRole('alert')).toBeVisible();
  await expect.poll(scrolls).toBe(1);

  await page.getByLabel('Progress bar').click();
  await expect.poll(() => requests.filter((r) => r.call === 'save').length).toBe(1);
  await expect(page.getByTestId('template-editor-save-state')).toHaveText('Saved');
  expect(await scrolls()).toBe(1);
});

test('an uploaded layout joins the preview once it is saved', async ({ mount, page }) => {
  let landed = false;
  await open(page, {
    layoutReview: () => (landed ? { json: layoutReview } : { status: 404, json: {} }),
  });
  await stubTemplateAssets(page, id, {});
  const held = gate();
  // The save answers with the manifest it was sent, once it is let go.
  await page.route(`**/api/templates/${id}`, async (r) => {
    if (r.request().method() !== 'PUT') return r.fallback();
    const { manifest } = r.request().postDataJSON() as Pick<TemplateEditorView, 'manifest'>;
    await held.opened;
    landed = true;
    return r.fulfill({
      json: { ...templateEditor, revision: templateEditor.revision + 1, manifest },
    });
  });
  await mount(<AppRoutes />, route('layouts'));
  const slides = page.getByTestId('look-preview-slide');
  await expect(slides).toHaveCount(3);

  await page.getByTestId('layout-files').setInputFiles([
    { name: 'layout.html', mimeType: 'text/html', buffer: Buffer.from('<div></div>') },
    { name: 'layout.css', mimeType: 'text/css', buffer: Buffer.from('div { gap: 1px; }') },
    {
      name: 'slots.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ name: 'card-sort', slots: {} })),
    },
  ]);
  await expect(page.getByTestId('template-editor-save-state')).toHaveText('Saving…');
  await settle(page);
  held.release();

  await expect(slides).toHaveCount(4);
});

test('a failed read on coming back to the tab says nothing', async ({ mount, page }) => {
  const requests = await open(page, {
    get: [
      { json: templateEditor },
      'network-down',
      { json: { ...templateEditor, name: 'Renamed elsewhere' } },
    ],
  });
  await mount(<AppRoutes />, route());
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toHaveText(templateEditor.name);
  const comeBack = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  await comeBack();
  await expect.poll(() => requests.filter((r) => r.call === 'get').length).toBe(2);
  await settle(page);
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.editorSaveError)).toHaveCount(0);
  await expect(page.getByTestId('template-editor-save-state')).toHaveText('Saved');

  await comeBack();
  await expect(heading).toHaveText('Renamed elsewhere');
});

test('focus goes to the heading after a discard', async ({ mount, page }) => {
  await open(page, {
    get: { json: { ...templateEditor, draftWaiting: true } },
    discardDraft: { json: templateEditor },
  });
  await mount(<AppRoutes />, route());

  await page
    .getByTestId('template-editor-draft-banner')
    .getByRole('button', { name: 'Discard draft' })
    .click();
  await page.getByRole('dialog').getByRole('button', { name: 'Discard draft' }).click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

const refusal = {
  status: 400,
  json: { error: 'manifest_invalid', message: 'label: at most 60 characters', path: 'label' },
};

test('a name put back to the saved one clears the refusal', async ({ mount, page }) => {
  await open(page, { get: { json: ready }, save: refusal });
  await mount(<AppRoutes />, route());
  const publish = page.getByTestId(TEMPLATES_TEST_IDS.publish);
  const name = page.getByLabel('Name', { exact: true });

  await name.fill('A name far too long');
  await name.blur();
  await expect(publish).toBeDisabled();
  await name.fill(ready.manifest.label);
  await name.blur();

  await expect(publish).toBeEnabled();
  await expect(page.getByTestId('template-editor-save-state')).toHaveText('Saved');
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.editorSaveError)).toHaveCount(0);
  await expect(page.getByText('label: at most 60 characters')).toHaveCount(0);
});

test('a heading family put back to the saved one clears the refusal', async ({ mount, page }) => {
  await open(page, {
    get: { json: ready },
    save: { status: 400, json: { ...refusal.json, path: 'type.head' } },
  });
  await mount(<AppRoutes />, route('fonts'));
  const publish = page.getByTestId(TEMPLATES_TEST_IDS.publish);
  const head = page.getByLabel('Heading family');

  await head.fill('Refused family');
  await head.blur();
  await expect(publish).toBeDisabled();
  await head.fill(ready.manifest.type.head);
  await head.blur();

  await expect(publish).toBeEnabled();
  await expect(head).not.toHaveAttribute('aria-invalid');
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.editorSaveError)).toHaveCount(0);
});

for (const { tab, label, field, saved, typed } of [
  { tab: 'basics', label: 'Name', field: 'label', saved: ready.manifest.label, typed: 'Too long' },
  {
    tab: 'fonts',
    label: 'Heading family',
    field: 'type.head',
    saved: ready.manifest.type.head,
    typed: 'Refused family',
  },
  {
    tab: 'palette',
    label: 'Accent',
    field: 'palette.accent',
    saved: ready.manifest.palette!.accent,
    typed: '#123456',
  },
]) {
  test(`a ${tab} refusal that lands after the value is put back marks nothing`, async ({
    mount,
    page,
  }) => {
    await open(page, { get: { json: ready } });
    const held = gate();
    let saves = 0;
    // The first save's refusal is held until the saved value is back in the box.
    await page.route(`**/api/templates/${id}`, async (r) => {
      if (r.request().method() !== 'PUT') return r.fallback();
      saves += 1;
      if (saves > 1) return r.fulfill({ json: { ...ready, revision: ready.revision + 1 } });
      await held.opened;
      return r.fulfill({ status: 400, json: { ...refusal.json, path: field } });
    });
    await mount(<AppRoutes />, route(tab));
    const input = page.getByLabel(label, { exact: true });

    await input.fill(typed);
    await input.blur();
    await expect.poll(() => saves).toBe(1);
    await input.fill(saved);
    await input.blur();
    held.release();
    await settle(page);

    await expect(input).toHaveValue(saved);
    await expect(input).not.toHaveAttribute('aria-invalid');
    await expect(page.getByTestId(TEMPLATES_TEST_IDS.editorSaveError)).toHaveCount(0);
    await expect(page.getByTestId('template-editor-save-state')).toHaveText('Saved');
    await expect(page.getByTestId(TEMPLATES_TEST_IDS.publish)).toBeEnabled();
  });
}

test('a refused colour is marked even when the box saved after it has moved on', async ({
  mount,
  page,
}) => {
  await open(page, { get: { json: ready } });
  const held = gate();
  let saves = 0;
  // The accent's save gets no answer, so the text colour's save carries the accent too, and is refused for it.
  await page.route(`**/api/templates/${id}`, async (r) => {
    if (r.request().method() !== 'PUT') return r.fallback();
    saves += 1;
    if (saves === 1) return r.abort('internetdisconnected');
    await held.opened;
    return r.fulfill({ status: 400, json: { ...refusal.json, path: 'palette.accent' } });
  });
  await mount(<AppRoutes />, route('palette'));
  const accent = page.getByLabel('Accent', { exact: true });
  const text = page.getByLabel('Text', { exact: true });

  await accent.fill('#123456');
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  await text.fill('#010203');
  await expect.poll(() => saves).toBe(2);
  await text.fill('#0102');
  held.release();

  await expect(accent).toHaveAttribute('aria-invalid', 'true');
  await expect(accent).toHaveValue('#123456');
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.publish)).toBeDisabled();
});

for (const { tab, label, field, saved } of [
  { tab: 'basics', label: 'Name', field: 'label', saved: ready.manifest.label },
  { tab: 'fonts', label: 'Heading family', field: 'type.head', saved: ready.manifest.type.head },
]) {
  test(`a ${tab} text refused on Retry holds Publish until put back`, async ({ mount, page }) => {
    const requests = await open(page, {
      get: { json: ready },
      save: ['network-down', { status: 400, json: { ...refusal.json, path: field } }],
    });
    await mount(<AppRoutes />, route(tab));
    const publish = page.getByTestId(TEMPLATES_TEST_IDS.publish);
    const input = page.getByLabel(label, { exact: true });

    await input.fill('Typed offline');
    await input.blur();
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect.poll(() => requests.filter((r) => r.call === 'save').length).toBe(2);
    await settle(page);

    await expect(input).toHaveValue('Typed offline');
    await expect(publish).toBeDisabled();
    await input.fill(saved);
    await expect(publish).toBeEnabled();
  });

  test(`a ${tab} text typed offline and put back is not sent later`, async ({ mount, page }) => {
    const requests = await open(page, {
      get: { json: ready },
      save: ['network-down', { json: { ...ready, revision: ready.revision + 1 } }],
    });
    await mount(<AppRoutes />, route(tab));
    const input = page.getByLabel(label, { exact: true });
    const saves = () => requests.filter((r) => r.call === 'save');

    await input.fill('Typed offline');
    await input.blur();
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
    await input.fill(saved);
    await input.blur();

    await expect(page.getByTestId('template-editor-save-state')).toHaveText('Saved');
    expect(JSON.stringify(saves().at(-1)?.body)).not.toContain('Typed offline');
  });
}

test('a refused tick does not hold Publish back', async ({ mount, page }) => {
  await open(page, {
    get: { json: ready },
    save: { status: 400, json: { error: 'manifest_invalid', message: 'Not that.' } },
  });
  await mount(<AppRoutes />, route());
  const publish = page.getByTestId(TEMPLATES_TEST_IDS.publish);

  await page.getByLabel('Progress bar').click();

  await expect(page.getByTestId(TEMPLATES_TEST_IDS.editorSaveError)).toContainText('Not that.');
  await expect(publish).toBeEnabled();
});

test('a name that is still wrong holds Publish back after another save', async ({
  mount,
  page,
}) => {
  const requests = await open(page, {
    get: { json: ready },
    save: [refusal, { json: { ...ready, revision: ready.revision + 1 } }],
  });
  await mount(<AppRoutes />, route());
  const publish = page.getByTestId(TEMPLATES_TEST_IDS.publish);
  const name = page.getByLabel('Name', { exact: true });

  await name.fill('A name far too long');
  await name.blur();
  await expect(publish).toBeDisabled();
  await page.getByLabel('Progress bar').click();
  await expect.poll(() => requests.filter((r) => r.call === 'save').length).toBe(2);
  await settle(page);

  await expect(page.getByTestId('template-editor-save-state')).toHaveText('Not saved');
  await expect(publish).toBeDisabled();
});
