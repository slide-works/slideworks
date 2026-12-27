import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { pageEditor, pages } from '../test-support/fixtures/pages';
import { playbookEditor } from '../test-support/fixtures/playbooks';
import { itemSharing, looks } from '../test-support/fixtures/screens';
import {
  PHONE,
  SIDEWAYS,
  SMALL_PHONE,
  expectDialogFits,
  expectNoSidewaysScroll,
  expectTouchSize,
  expectUncovered,
  fontsLoaded,
} from '../test-support/phone';
import { expectShareRowsWhole } from '../test-support/shareRows';
import { stubPagesApi } from '../test-support/stubPagesApi';
import { stubPlaybooksApi } from '../test-support/stubPlaybooksApi';
import { stubTeamsApi } from '../test-support/stubTeamsApi';
import { TemplateDialog } from './editor/TemplateDialog';
import { EditorHeaderHarness } from './editor/testing/EditorHeaderHarness';
import { FileViewDialog } from './pages/files/FileViewDialog';
import { PAGE_FILES_TEST_IDS } from './pages/files/testIds';
import { PagePicker } from './pages/PagePicker';
import { VisibilityConfirmDialog } from './pages/VisibilityConfirmDialog';
import { PICKER_TEST_IDS } from './pages/picker/testIds';
import { PageShare } from './pages/sharing/PageShare';
import { PAGE_SHARE_TEST_IDS } from './pages/sharing/testIds';
import { PAGES_TEST_IDS } from './pages/testIds';
import { PLAYBOOK_EDITOR_TEST_IDS } from './editor/testIds';
import { PLAYBOOK_SHARE_TEST_IDS } from './sharing/testIds';
import type { PlaybookEditorView } from './types';

// The playbooks' and pages' dialogs on a phone: their buttons stay on screen, with long names and with a refusal.
const LONG = 'Quarterlyplatformreliabilityandcapacityreviewforeveryone';
const EMAIL = 'maximiliane.vanderbergen-oyelaran@platform-engineering.example-organisation.test';
// Initials only: the sample's picture addresses answer nothing here.
const avatar = { ...itemSharing.owner.avatar!, pictureUrl: null };
const people = [
  { ...itemSharing.people[0], email: EMAIL, name: LONG, access: 'write', avatar },
  { ...itemSharing.people[0], email: 'alex@team.example', access: 'read', avatar },
  { ...itemSharing.people[0], email: 'mira@team.example', access: 'read', avatar },
];
const sharing = {
  ...itemSharing,
  level: 'named',
  owner: { ...itemSharing.owner, avatar },
  people,
};
const LIMIT = 'You can share with 10 new people an hour. Try again at 2026-11-23 15:42 UTC.';
const limited = { status: 429, json: { error: 'rate_limited', message: LIMIT } };

const own: PlaybookEditorView = {
  ...playbookEditor,
  name: LONG,
  canEdit: true,
  isOwner: true,
  source: 'yours',
  through: null,
  owner: null,
  visibility: 'named',
};

const SIZES = [
  ['360x740', PHONE, false],
  ['320x568', SMALL_PHONE, false],
  ['740x360', SIDEWAYS, false],
  ['360x740 at 200% text', PHONE, true],
  ['320x568 at 200% text', SMALL_PHONE, true],
] as const;

const enlarge = (page: Page) => page.addStyleTag({ content: 'html { font-size: 200% }' });

// `fits` is false where text at 200% makes a file's own lines wider than its box; the buttons are still checked.
async function expectButtons(dialog: Locator, buttons: Locator[], fits = true) {
  for (const button of buttons) {
    if (fits) await expectDialogFits(dialog, button);
    await expectUncovered(button);
    await expectTouchSize(button);
  }
}

for (const [size, phone, large] of SIZES) {
  test.describe(size, () => {
    test.use(phone);

    test(`SharePlaybook_WithThreePeople_ShouldShowSaveWithoutScrolling ${size}`, async ({
      mount,
      page,
    }) => {
      await stubTeamsApi(page);
      await stubPlaybooksApi(page, {
        getSharing: { json: sharing },
        putSharing: limited,
      });
      await mount(<EditorHeaderHarness view={own} />);
      if (large) await enlarge(page);
      await page.getByRole('button', { name: 'Share' }).click();
      const dialog = page.getByTestId(PLAYBOOK_SHARE_TEST_IDS.dialog);
      const save = dialog.getByTestId(PLAYBOOK_SHARE_TEST_IDS.save);
      await expect(dialog.getByTestId('sharing-person')).toHaveCount(3);
      await fontsLoaded(page);
      await expectButtons(dialog, [save, dialog.getByTestId(PLAYBOOK_SHARE_TEST_IDS.cancel)]);
      await expectShareRowsWhole(dialog);

      await save.click();

      await expect(dialog.getByTestId(PLAYBOOK_SHARE_TEST_IDS.limitError)).toContainText(LIMIT);
      await expectButtons(dialog, [save]);
    });

    test(`SharePlaybook_WhenAPrivatePageHasALongName_ShouldNotScrollSideways ${size}`, async ({
      mount,
      page,
    }) => {
      await stubTeamsApi(page);
      await stubPlaybooksApi(page, {
        getSharing: { json: { ...sharing, privatePages: [LONG + LONG] } },
      });
      await mount(<EditorHeaderHarness view={own} />);
      if (large) await enlarge(page);
      await page.getByRole('button', { name: 'Share' }).click();
      const dialog = page.getByTestId(PLAYBOOK_SHARE_TEST_IDS.dialog);
      await expect(dialog.getByTestId(PLAYBOOK_SHARE_TEST_IDS.privateNote)).toContainText(LONG);
      await fontsLoaded(page);

      await expectButtons(dialog, [dialog.getByTestId(PLAYBOOK_SHARE_TEST_IDS.save)]);
      await expectNoSidewaysScroll(page);
    });

    test(`SharePage_WithThreePeople_ShouldShowSaveWithoutScrolling ${size}`, async ({
      mount,
      page,
    }) => {
      await stubTeamsApi(page);
      await stubPagesApi(page, {
        getSharing: { json: { ...sharing, everyone: null, privatePages: [] } },
        putSharing: limited,
      });
      await mount(<PageShare view={pageEditor} onShared={() => {}} onUsedInChanged={() => {}} />);
      if (large) await enlarge(page);
      await page.getByTestId(PAGE_SHARE_TEST_IDS.open).click();
      const dialog = page.getByTestId(PAGE_SHARE_TEST_IDS.dialog);
      const save = dialog.getByTestId('sharing-save');
      await expect(dialog.getByTestId('sharing-person')).toHaveCount(3);
      await fontsLoaded(page);
      await expectButtons(dialog, [save, dialog.getByTestId('sharing-cancel')]);
      await expectShareRowsWhole(dialog);

      await save.click();

      await expect(dialog.getByTestId('sharing-error')).toContainText('10 new people');
      await expectButtons(dialog, [save]);

      // A team's people, once shown, have room to be read.
      await dialog.getByTestId('sharing-team-show').first().click();
      const members = dialog.getByTestId('sharing-team-people');
      await expect(members.getByTestId('sharing-team-person').first()).toBeVisible();
      expect((await members.boundingBox())!.width).toBeGreaterThanOrEqual(100);
      await expectButtons(dialog, [save]);
    });

    test(`ChooseATemplate_WhenItOpens_ShouldShowItsButtons ${size}`, async ({ mount, page }) => {
      const longNamed = {
        ...looks,
        templates: looks.templates.map((entry) => ({ ...entry, label: LONG, purpose: LONG })),
      };
      await mount(
        <TemplateDialog looks={longNamed} selected={null} onUse={() => {}} onClose={() => {}} />,
      );
      if (large) await enlarge(page);
      const dialog = page.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.templateDialog);
      await fontsLoaded(page);

      await expectButtons(dialog, [
        dialog.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.chooseTemplate),
        dialog.getByTestId(PLAYBOOK_EDITOR_TEST_IDS.cancelTemplate),
      ]);
    });

    test(`PagePicker_WhenALongPageIsChosen_ShouldKeepAddInView ${size}`, async ({
      mount,
      page,
    }) => {
      const many = Array.from({ length: 12 }, (_, i) => ({
        ...pages.pages[0],
        id: `pg_${i}`,
        name: `${LONG} ${i}`,
      }));
      await stubPagesApi(page, {
        list: { json: { pages: many, nextCursor: null } },
        get: { json: { ...pageEditor, name: LONG, text: `${LONG}\n`.repeat(80) } },
      });
      await mount(
        <PagePicker
          open
          playbookName={LONG}
          inPlaybook={[]}
          onPick={() => {}}
          onClose={() => {}}
        />,
      );
      if (large) await enlarge(page);
      const dialog = page.getByTestId(PAGES_TEST_IDS.picker);
      const add = dialog.getByTestId(PICKER_TEST_IDS.add);
      const search = dialog.getByTestId(PICKER_TEST_IDS.search);
      // By keyboard: focus scrolls the row clear of the search box and the foot, which a click's own scroll does not.
      const choice = dialog.getByTestId(PICKER_TEST_IDS.row('pg_9')).getByRole('radio');
      // The rows reflow when the web font arrives, which can move a row that already has the focus under the search box.
      await expect(choice).toBeVisible();
      await fontsLoaded(page);
      await choice.focus();
      await expectUncovered(choice);
      await page.keyboard.press('Space');
      await expect(dialog.getByTestId(PICKER_TEST_IDS.previewText)).toContainText(LONG);
      await fontsLoaded(page);

      await expectButtons(dialog, [add, dialog.getByTestId(PICKER_TEST_IDS.cancel)]);
      await expect(dialog.locator('footer').getByText(`${LONG} 9`)).toBeInViewport();
      // One scroll, the dialog's own.
      expect(
        await dialog.evaluate(
          (root) =>
            [...root.querySelectorAll('*')].filter(
              (el) =>
                /auto|scroll/.test(getComputedStyle(el).overflowY) &&
                el.scrollHeight > el.clientHeight,
            ).length,
        ),
      ).toBe(0);
      // The search box stays put while the list scrolls under it, except sideways, where it scrolls away with the rest.
      await dialog.evaluate((root) => (root.scrollTop = root.scrollHeight / 2));
      if (page.viewportSize()!.height > 480) await expectUncovered(search);
      else await expect(search).not.toBeInViewport();
      await expectUncovered(add);
    });

    test(`ConfirmVisibility_WhenANameIsLong_ShouldKeepItsButtonsOnScreen ${size}`, async ({
      mount,
      page,
    }) => {
      await mount(
        <VisibilityConfirmDialog
          open
          title={`Make “${LONG}” and its pages public?`}
          lines={[`Anyone signed in can then see ${LONG}${LONG}.`]}
          note={<p className="text-meta">{LONG + LONG}</p>}
          confirmLabel="Make both public"
          busy={false}
          onConfirm={() => {}}
          onCancel={() => {}}
        />,
      );
      if (large) await enlarge(page);
      const dialog = page.getByTestId(PAGES_TEST_IDS.visibilityDialog);
      await fontsLoaded(page);

      expect(
        await dialog.evaluate((root) => root.scrollWidth - root.clientWidth),
      ).toBeLessThanOrEqual(0);
      for (const id of [PAGES_TEST_IDS.visibilityConfirm, PAGES_TEST_IDS.visibilityCancel]) {
        const button = dialog.getByTestId(id);
        // At 200% text the buttons are below the fold, reached by scrolling.
        if (large) await button.scrollIntoViewIfNeeded();
        else await expectDialogFits(dialog, button);
        await expectUncovered(button);
        await expectTouchSize(button);
      }
    });

    test(`FileViewer_WhenTheFileIsLong_ShouldKeepCloseInView ${size}`, async ({ mount, page }) => {
      const [file] = pageEditor.files;
      await mount(
        <FileViewDialog
          open={{ file: { ...file, name: `${LONG}.py` }, text: 'print(1)\n'.repeat(300) }}
          pageName={LONG}
          owner={LONG}
          onDownload={() => {}}
          onClose={() => {}}
        />,
      );
      if (large) await enlarge(page);
      const dialog = page.getByTestId(PAGE_FILES_TEST_IDS.dialog);
      await fontsLoaded(page);

      await expectButtons(dialog, [dialog.getByTestId(PAGE_FILES_TEST_IDS.close)], !large);
      await expectNoSidewaysScroll(page);
    });
  });
}

test.describe('740x360 at 200% text, the share page dialog', () => {
  test.use(SIDEWAYS);

  test('SharePage_WhenTheTextIsTwiceAsLargeSideways_ShouldShowWholeRows', async ({
    mount,
    page,
  }) => {
    await stubTeamsApi(page);
    await stubPagesApi(page, {
      getSharing: { json: { ...sharing, everyone: null, privatePages: [] } },
    });
    await mount(<PageShare view={pageEditor} onShared={() => {}} onUsedInChanged={() => {}} />);
    await enlarge(page);
    await page.getByTestId(PAGE_SHARE_TEST_IDS.open).click();
    const dialog = page.getByTestId(PAGE_SHARE_TEST_IDS.dialog);
    await expect(dialog.getByTestId('sharing-person')).toHaveCount(3);
    await fontsLoaded(page);

    await expectButtons(dialog, [dialog.getByTestId('sharing-save')]);
    await expectShareRowsWhole(dialog);
    await expectNoSidewaysScroll(page);
  });
});
