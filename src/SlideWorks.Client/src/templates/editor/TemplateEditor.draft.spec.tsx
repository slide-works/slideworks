import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { me } from '../../test-support/fixtures/screens';
import { editorTabProps, templateEditor } from '../../test-support/fixtures/templates';
import { stubApi } from '../../test-support/stubApi';
import { stubTemplatesApi } from '../../test-support/stubTemplatesApi';
import { TEMPLATES_TEST_IDS } from '../testIds';
import type { TemplateEditorView } from '../types';
import { EditorPreview } from './EditorPreview';
import { PublishChecklist } from './PublishChecklist';

// SW-1857: the editor says when a published template has unpublished changes, has Publish in its header, counts only
// what blocks and previews the draft's settings.
const route = { hooksConfig: { route: `/templates/${templateEditor.id}/edit` } };
const waiting: TemplateEditorView = { ...templateEditor, draftWaiting: true };

const openWith = async (page: Page, responses: Parameters<typeof stubTemplatesApi>[1]) => {
  await stubApi(page, { '/api/me': { json: me } });
  return stubTemplatesApi(page, responses);
};

test('a draft that is waiting shows a banner and can be discarded', async ({ mount, page }) => {
  const requests = await openWith(page, {
    get: { json: waiting },
    discardDraft: { json: templateEditor },
  });
  await mount(<AppRoutes />, route);
  const banner = page.getByTestId('template-editor-draft-banner');
  await expect(banner).toContainText(`Draft of version ${waiting.version + 1}.`);
  await expect(banner).toContainText(`3 decks are on version ${waiting.version}`);

  await banner.getByRole('button', { name: 'Discard draft' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Discard draft' }).click();

  await expect(banner).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(requests.find((r) => r.call === 'discardDraft')?.body).toEqual({
    revision: waiting.revision,
  });
});

test('there is no banner when the draft matches the published version', async ({ mount, page }) => {
  await openWith(page, {});
  await mount(<AppRoutes />, route);
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.publish)).toBeVisible();
  await expect(page.getByTestId('template-editor-draft-banner')).toHaveCount(0);
});

test('Publish and the count left are in the header', async ({ mount, page }) => {
  await openWith(page, {});
  await mount(<AppRoutes />, route);
  const header = page.getByTestId(TEMPLATES_TEST_IDS.editor).locator('header');
  await expect(header.getByTestId(TEMPLATES_TEST_IDS.publish)).toBeDisabled();
  await expect(header).toContainText('Fix 2 checks to publish');
});

test('a warning that does not block is not counted', async ({ mount, page }) => {
  const draft: TemplateEditorView = {
    ...templateEditor,
    canPublish: true,
    checklist: [
      {
        key: 'fonts',
        label: 'Fonts fit slide text',
        state: 'todo',
        detail: 'No bold weight.',
        tab: 'fonts',
        blocks: false,
      },
    ],
  };
  await mount(<PublishChecklist {...editorTabProps({ draft })} />);
  await expect(page.getByTestId('checklist-count')).toHaveText('All clear');
  await expect(page.getByTestId('checklist-row')).toContainText('You can publish like this.');
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.publish)).toBeEnabled();
});

test('a change that is not saved holds Publish back', async ({ mount, page }) => {
  await mount(
    <PublishChecklist
      {...editorTabProps({ draft: { ...templateEditor, canPublish: true, checklist: [] } })}
      unsaved
    />,
  );
  await expect(page.getByTestId(TEMPLATES_TEST_IDS.publish)).toBeDisabled();
});

const withDraftStamp = (draft: boolean): TemplateEditorView => ({
  ...templateEditor,
  manifest: {
    ...templateEditor.manifest,
    chrome: { ...templateEditor.manifest.chrome, draft, tracker: true, footer: 'author' },
  },
});

test('the preview follows the chrome settings', async ({ mount, page }) => {
  const component = await mount(<EditorPreview draft={withDraftStamp(false)} />);
  const slides = page.getByTestId('look-preview-slide');
  await expect(slides).toHaveCount(3);
  await expect(slides.first()).not.toContainText('Draft');
  await expect(page.getByTestId('part-tracker')).toContainText('Slice it');
  await expect(page.getByTestId('slide-footer-text')).toHaveText(
    '3 / 3 · Ship smaller · Sam Rivera',
  );
  const [first, second] = await Promise.all([
    slides.nth(0).boundingBox(),
    slides.nth(1).boundingBox(),
  ]);
  expect(first!.width).toBeGreaterThan(second!.width * 1.9);

  await component.update(<EditorPreview draft={withDraftStamp(true)} />);
  await expect(slides.first()).toContainText('Draft');
});

test("the preview draws the draft's custom layouts", async ({ mount, page }) => {
  await stubTemplatesApi(page);
  const draft: TemplateEditorView = {
    ...templateEditor,
    manifest: {
      ...templateEditor.manifest,
      customLayouts: [{ name: 'card-sort', file: 'asset-1' }],
    },
  };
  await mount(<EditorPreview draft={draft} />);
  await expect(page.getByTestId('look-preview-slide')).toHaveCount(4);
});
