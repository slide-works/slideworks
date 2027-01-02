import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { DeckFilesHarness } from '../test-support/DeckFilesHarness';
import { deckPage } from '../test-support/fixtures/screens';
import { gate, settle } from '../test-support/gate';
import {
  PHONE,
  SMALL_PHONE,
  expectNoSidewaysScroll,
  expectTouchSize,
  fontsLoaded,
} from '../test-support/phone';
import { expectThemeBar } from '../test-support/uploadBar';
import { stubDeckFilesPage } from '../test-support/stubDeckFilesPage';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';

type Scene = Awaited<ReturnType<typeof stubDeckFilesPage>>;

const FIRST = 'exercise-4-business-model.pdf';
const GONE = 'That file is no longer in this deck.';

const detail = (page: Page) => page.getByTestId(IDS.detail);
const part = (page: Page, id: string) => detail(page).getByTestId(id);
const choose = (page: Page, name = 'new.pdf') =>
  part(page, IDS.replaceInput).setInputFiles({
    name,
    mimeType: 'application/pdf',
    buffer: Buffer.from('sample'),
  });
const release = (page: Page) =>
  page.evaluate(() => window.dispatchEvent(new Event('harness:release')));

// A call by someone else, or by an agent: it changes the stub's file behind the page.
const elsewhere = (page: Page, scene: Scene, method: string, path: string, body?: unknown) =>
  page.evaluate(
    async ([url, method, body]) => {
      await fetch(url!, { method: method!, body: body ?? null });
    },
    [
      `/api/decks/${scene.deckId}/files/df_Sample1${path}`,
      method,
      body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body),
    ],
  );
const pushed = (scene: Scene) => scene.hub.push({ type: 'filesChanged', deckId: scene.deckId });
// The deck is joined and read again for the join: only now does a pushed event arrive.
const joined = (scene: Scene) => expect.poll(scene.reads).toBe(2);

async function openFirst(page: Page) {
  await page.getByTestId(IDS.button).click();
  await page.getByTestId(IDS.rowOpen).first().click();
  await expect(part(page, IDS.name)).toBeVisible();
}

const content = (scene: Scene, version: number) =>
  `/api/decks/${scene.deckId}/files/df_Sample1/versions/${version}/content`;

test('FileDetail_ShouldShowTheFileAndItsSectionsInOrder', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);

  await expect(part(page, IDS.name)).toHaveText(FIRST);
  await expect(part(page, IDS.slide)).toHaveCount(2);
  await expect(part(page, IDS.slide).first()).toContainText(deckPage.slides[1]!.headline!);
  await expect(part(page, IDS.note)).toHaveValue('');
  await expect(part(page, IDS.version)).toHaveText(/Version 1, in useYou · just now1\.2 MB/);
  await expect(detail(page).getByRole('heading', { level: 5 })).toHaveText([
    'Slides it goes with',
    'Versions',
  ]);
  await expect(part(page, IDS.download)).toHaveAttribute('href', content(scene, 1));
  await expect(part(page, IDS.download)).toHaveAttribute('download', '');
  await expect(part(page, IDS.upload)).toHaveCount(0);
});

test('Replace_WhileItUploads_ShouldShowProgressAboveVersionsAndCancel', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await openFirst(page);
  await choose(page);

  await expect(part(page, IDS.uploadProgress)).toHaveText('Uploading, 62% of 6 B');
  await expectThemeBar(part(page, IDS.upload).getByRole('progressbar'), 0.62);
  const row = (await part(page, IDS.upload).boundingBox())!;
  const versions = (await part(page, IDS.versions).boundingBox())!;
  expect(row.y + row.height).toBeLessThan(versions.y);
  // A download during the upload is not a way out of the page.
  const download = page.waitForEvent('download');
  await part(page, IDS.download).click();
  expect((await download).url()).toContain(content(scene, 1));
  await expect(page.getByTestId('leave-dialog')).toHaveCount(0);
  await expect(part(page, IDS.upload)).toHaveCount(1);

  await part(page, IDS.uploadCancel).click();
  await expect(part(page, IDS.upload)).toHaveCount(0);
  await expect(part(page, IDS.replace)).toBeFocused();
  await expect(part(page, IDS.version)).toHaveCount(1);
});

test('Replace_WhenItFinishes_ShouldAddTheVersionInUse', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await openFirst(page);
  await choose(page);
  await part(page, IDS.uploadCancel).focus();

  await release(page);

  await expect(part(page, IDS.version)).toHaveCount(2);
  await expect(part(page, IDS.version).first()).toContainText('Version 2, in use');
  await expect(part(page, IDS.replace)).toBeFocused();
  await expect(part(page, IDS.name)).toHaveText(FIRST);
  await expect(part(page, IDS.download)).toHaveAttribute('href', content(scene, 2));
});

test('Replace_WhenItFinishes_ShouldSayItOnceAndNotAgainOnAnotherFace', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness holdAt={62} />, scene.route);
  await openFirst(page);
  // What a screen reader is told: each change of a status that speaks of an upload.
  await page.evaluate(() => {
    const heard: string[] = [];
    Object.assign(window, { heard });
    new MutationObserver((changes) => {
      const said = new Set<Element>();
      for (const change of changes) {
        const nodes = [change.target, ...change.addedNodes];
        for (const node of nodes) {
          const element = node instanceof Element ? node : node.parentElement;
          const status = element?.closest('[role="status"]');
          if (status) said.add(status);
          element?.querySelectorAll('[role="status"]').forEach((inner) => said.add(inner));
        }
      }
      for (const status of said) {
        if (status.textContent?.includes('uploaded')) heard.push(status.textContent);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const heard = () => page.evaluate(() => (window as unknown as { heard: string[] }).heard);
  const said = page.getByTestId(IDS.finished);
  await choose(page);

  await release(page);

  await expect(said).toHaveText(`${FIRST} is uploaded.`);
  await expect(part(page, IDS.version)).toHaveCount(2);
  await page.getByTestId(IDS.back).click();
  await expect(page.getByTestId(IDS.list)).toBeVisible();
  await page.getByTestId(IDS.rowOpen).first().click();
  await expect(part(page, IDS.name)).toBeVisible();
  await settle(page);
  expect(await heard()).toEqual([`${FIRST} is uploaded.`]);
  await expect(said).toHaveCount(1);

  await page.getByTestId(IDS.close).click();
  await openFirst(page);
  await expect(said).toHaveText('');
  await page.getByTestId(IDS.back).click();
  await expect(said).toHaveText('');
  expect(await heard()).toEqual([`${FIRST} is uploaded.`]);
});

test('Replace_WhenRefused_ShouldShowTheSentenceAndDismiss', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { answers: ['file_too_large'] });
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);
  await choose(page);

  await expect(part(page, IDS.uploadMessage)).toHaveText(
    'That file is over 50 MB. Link to it from a slide instead.',
  );
  await part(page, IDS.uploadDismiss).click();
  await expect(part(page, IDS.upload)).toHaveCount(0);
  await expect(part(page, IDS.replace)).toBeFocused();
});

test('Replace_WithTwentyFiles_ShouldStillWork', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { files: 20 });
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);

  await choose(page);

  await expect(part(page, IDS.version)).toHaveCount(2);
});

test('Remove_ShouldGoBackToTheList', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);

  await part(page, IDS.remove).click();

  await expect(page.getByTestId(IDS.list)).toBeVisible();
  await expect(page.getByTestId(IDS.row)).toHaveCount(5);
  await expect(page.getByTestId(IDS.undo)).toBeFocused();
});

test('Remove_OnADoubleClick_ShouldRemoveOnce', async ({ mount, page }) => {
  const removed = gate();
  const scene = await stubDeckFilesPage(page, { answers: [{ held: removed.opened }] });
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);

  await part(page, IDS.remove).dblclick();
  await settle(page);
  removed.release();

  await expect(page.getByTestId(IDS.undo)).toBeFocused();
  await settle(page);
  expect(scene.api.writes).toEqual(['DELETE /df_Sample1']);
  await expect(page.getByTestId(IDS.notice)).toHaveCount(0);
});

test('Remove_WhenTheListIsUpByTheSecondClick_ShouldPressNothingThere', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);
  await part(page, IDS.remove).click();
  const undo = page.getByTestId(IDS.undo);
  await expect(undo).toBeVisible();

  // The second click of a double click, over Undo.
  await undo.hover();
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  await settle(page);

  expect(scene.api.writes).toEqual(['DELETE /df_Sample1']);
  await undo.click();
  await expect(page.getByTestId(IDS.row)).toHaveCount(6);
});

test('UseThisOne_OnADoubleClick_ShouldSwitchOnce', async ({ mount, page }) => {
  const used = gate();
  const scene = await stubDeckFilesPage(page, { answers: ['ok', { held: used.opened }] });
  await elsewhere(page, scene, 'POST', '/versions', 'second');
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);

  await part(page, IDS.versionUse).dblclick();
  await settle(page);
  used.release();

  await expect(part(page, IDS.version).nth(1)).toContainText('Version 1, in use');
  await settle(page);
  expect(scene.api.writes.filter((write) => write.endsWith('/use'))).toHaveLength(1);
});

test('UseThisOne_WhenDownloadIsThereByTheSecondClick_ShouldNotDownload', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await elsewhere(page, scene, 'POST', '/versions', 'second');
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);
  const downloads: string[] = [];
  page.on('download', (download) => downloads.push(download.url()));
  const button = (await part(page, IDS.versionUse).boundingBox())!;
  // Near its end, where the Download link that takes its place is too.
  const x = button.x + button.width - 12;
  const y = button.y + button.height / 2;

  await page.mouse.click(x, y);
  const link = part(page, IDS.versionDownload);
  await expect(part(page, IDS.version).nth(1).getByTestId(IDS.versionDownload)).toBeVisible();
  const box = (await link.boundingBox())!;
  expect(x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height).toBe(true);
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  await settle(page);

  expect(downloads).toEqual([]);
  await link.click();
  await expect.poll(() => downloads.length).toBe(1);
});

test('Remove_WhenTheCallFails_ShouldKeepTheFileAndSayWhy', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, { answers: ['network-down'] });
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);

  await part(page, IDS.remove).click();

  await expect(part(page, IDS.error)).toHaveText("Can't reach SlideWorks.");
  await expect(part(page, IDS.name)).toHaveText(FIRST);
});

for (const [what, act] of [
  [
    'a rename',
    async (page: Page) => {
      await part(page, IDS.rename).click();
      await part(page, IDS.nameInput).fill('other.pdf');
      await part(page, IDS.nameInput).press('Enter');
    },
  ],
  ['a slide taken off', (page: Page) => part(page, IDS.slideRemove).first().click()],
  [
    'a note, by ‹ Files',
    async (page: Page) => {
      await part(page, IDS.note).fill('Print it');
      await page.getByTestId(IDS.back).click();
    },
  ],
] as const) {
  test(`FileDetail_WhenTheFileIsGoneAt ${what}, ShouldGoToTheListAndSayWhy`, async ({
    mount,
    page,
  }) => {
    const scene = await stubDeckFilesPage(page);
    await mount(<DeckFilesHarness />, scene.route);
    await openFirst(page);
    await elsewhere(page, scene, 'DELETE', '');

    await act(page);

    await expect(page.getByTestId(IDS.notice)).toHaveText(GONE);
    await expect(page.getByTestId(IDS.list)).toBeVisible();
  });
}

test('Note_WhenTheFileIsGoneAndClosePressed_ShouldGoToTheListAndStayOpen', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);
  await elsewhere(page, scene, 'DELETE', '');
  await part(page, IDS.note).fill('Print it');

  await part(page, IDS.note).press('Escape');

  await expect(page.getByTestId(IDS.notice)).toHaveText(GONE);
});

test('RemoveChip_ShouldUnlinkThatSlideAndKeepOneAnotherEditorAdded', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);
  await expect(part(page, IDS.slide).locator('b')).toHaveText(['2', '3']);
  // Not pushed: the window doesn't know of slide 1 yet.
  await elsewhere(page, scene, 'PUT', `/slides/${deckPage.slides[0]!.id}`);

  await part(page, IDS.slide).nth(1).getByTestId(IDS.slideRemove).click();

  await expect(part(page, IDS.slide).locator('b')).toHaveText(['1', '2']);
  await expect(part(page, IDS.slideAdd)).toBeFocused();
  expect(scene.api.writes.at(-1)).toBe(`DELETE /df_Sample1/slides/${deckPage.slides[2]!.id}`);
});

test('SlidePicker_ShouldFilterAndTakeASlideByKeyboard', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);
  await part(page, IDS.slideRemove).first().click();
  await part(page, IDS.slideRemove).first().click();
  await expect(part(page, IDS.slide)).toHaveCount(0);

  await part(page, IDS.slideAdd).press('Enter');
  await expect(part(page, IDS.slideFilter)).toBeFocused();
  await expect(part(page, IDS.slideChoice)).toHaveCount(3);
  await page.keyboard.press('Escape');
  await expect(part(page, IDS.slidePicker)).toHaveCount(0);
  await expect(part(page, IDS.slideAdd)).toBeFocused();
  await expect(page.getByTestId(IDS.dialog)).toBeVisible();

  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  const second = part(page, IDS.slideChoice).nth(1);
  await expect(second).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(part(page, IDS.slide).locator('b')).toHaveText(['2']);
  await expect(part(page, IDS.slideAdd)).toBeFocused();

  await part(page, IDS.slideAdd).click();
  // Its headline runs over two lines.
  await part(page, IDS.slideFilter).fill('one story. ship half');
  await expect(part(page, IDS.slideChoice)).toHaveCount(1);
  await part(page, IDS.slideFilter).fill('no such slide');
  await expect(part(page, IDS.slidePicker).getByRole('status')).toHaveText('No slide matches.');
  await part(page, IDS.slideFilter).fill('');
  await part(page, IDS.slideChoice).last().click();
  await expect(part(page, IDS.slide).locator('b')).toHaveText(['2', '3']);
});

test('SlidePicker_WhenSlideNumbersChangeWhileOpen_ShouldKeepTheSameSlideActive', async ({
  mount,
  page,
}) => {
  const view: { slides?: typeof deckPage.slides } = {};
  const scene = await stubDeckFilesPage(page, { view });
  await mount(<DeckFilesHarness />, scene.route);
  await joined(scene);
  await openFirst(page);
  await part(page, IDS.slideRemove).first().click();
  await part(page, IDS.slideRemove).first().click();
  await expect(part(page, IDS.slide)).toHaveCount(0);
  await part(page, IDS.slideAdd).click();
  await page.keyboard.press('ArrowDown');
  const chosen = deckPage.slides[1]!;

  // The first two slides swap places.
  const [one, two, three] = deckPage.slides;
  view.slides = [{ ...two!, number: 1 }, { ...one!, number: 2 }, three!];
  pushed(scene);

  const active = part(page, IDS.slidePicker).getByRole('option', { selected: true });
  await expect(active).toHaveText(`1${chosen.headline}`);
  await expect(part(page, IDS.slideFilter)).toBeFocused();
});

test('UseThisOne_ShouldMoveInUseAndDownloadThatVersion', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await elsewhere(page, scene, 'POST', '/versions', 'second');
  await elsewhere(page, scene, 'POST', '/versions', 'third!');
  await mount(<DeckFilesHarness />, scene.route);
  await page.getByTestId(IDS.button).click();
  await page.getByTestId(IDS.rowOpen).first().click();
  const rows = part(page, IDS.version);
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0).getByTestId(IDS.versionInUse)).toBeVisible();
  await expect(part(page, IDS.versionDownload)).toHaveAttribute('href', content(scene, 3));

  await rows.nth(1).getByTestId(IDS.versionUse).click();

  await expect(rows.nth(1).getByTestId(IDS.versionInUse)).toBeVisible();
  await expect(part(page, IDS.versionInUse)).toHaveCount(1);
  await expect(rows.nth(1)).toBeFocused();
  const link = rows.nth(1).getByTestId(IDS.versionDownload);
  await expect(link).toHaveAttribute('href', content(scene, 2));
  await expect(link).toHaveAttribute('download', '');
  await expect(part(page, IDS.download)).toHaveAttribute('href', content(scene, 2));
  const download = page.waitForEvent('download');
  await link.click();
  expect((await download).url()).toContain(content(scene, 2));
});

test('UseThisOne_WhenItFails_ShouldSayWhyInSight', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const answers = Array.from({ length: 29 }, () => 'ok' as const);
  const scene = await stubDeckFilesPage(page, { answers: [...answers, 'network-down'] });
  for (let i = 2; i <= 30; i += 1) await elsewhere(page, scene, 'POST', '/versions', 'next');
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);

  await part(page, IDS.versionUse).last().click();

  await expect(part(page, IDS.error)).toHaveText("Can't reach SlideWorks.");
  await expect(part(page, IDS.error)).toBeInViewport({ ratio: 1 });
});

test('FocusedControl_WhenSomeoneElsesChangeTakesIt_ShouldKeepTheFocusNearby', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await joined(scene);
  await openFirst(page);

  await part(page, IDS.versionDownload).focus();
  await elsewhere(page, scene, 'POST', '/versions', 'second');
  pushed(scene);
  await expect(part(page, IDS.version)).toHaveCount(2);
  await expect(part(page, IDS.version).nth(1)).toBeFocused();

  await part(page, IDS.slideRemove).first().focus();
  await elsewhere(page, scene, 'DELETE', `/slides/${deckPage.slides[1]!.id}`);
  pushed(scene);
  await expect(part(page, IDS.slide)).toHaveCount(1);
  await expect(part(page, IDS.slideAdd)).toBeFocused();
});

test('SlidePicker_WhenNumbersSwapUnderAnUntouchedPicker_ShouldKeepTheSameSlideActive', async ({
  mount,
  page,
}) => {
  const view: { slides?: typeof deckPage.slides } = {};
  const scene = await stubDeckFilesPage(page, { view });
  await mount(<DeckFilesHarness />, scene.route);
  await joined(scene);
  await openFirst(page);
  await part(page, IDS.slideRemove).first().click();
  await part(page, IDS.slideRemove).first().click();
  await expect(part(page, IDS.slide)).toHaveCount(0);
  await part(page, IDS.slideAdd).click();
  const active = part(page, IDS.slidePicker).getByRole('option', { selected: true });
  const [one, two, three] = deckPage.slides;
  await expect(active).toHaveText(`1${one!.headline}`);

  view.slides = [{ ...two!, number: 1 }, { ...one!, number: 2 }, three!];
  pushed(scene);

  await expect(active).toHaveText(`2${one!.headline}`);
});

for (const [how, act] of [
  ['Enter on an untouched field', (page: Page) => part(page, IDS.nameInput).press('Enter')],
  ['Save on an untouched field', (page: Page) => part(page, IDS.renameSave).click()],
] as const) {
  test(`Rename_WhenAnAgentRenamesThen ${how}, ShouldKeepTheAgentsName`, async ({ mount, page }) => {
    const scene = await stubDeckFilesPage(page);
    await mount(<DeckFilesHarness />, scene.route);
    await joined(scene);
    await openFirst(page);
    await part(page, IDS.rename).click();
    await elsewhere(page, scene, 'PUT', '', { name: 'agents.pdf' });
    pushed(scene);
    await expect(page.getByTestId(IDS.title)).toHaveText('agents.pdf');

    await act(page);

    await expect(part(page, IDS.name)).toHaveText('agents.pdf');
    await settle(page);
    expect(scene.api.view().items[0]!.name).toBe('agents.pdf');
  });
}

test('Rename_EscWhileItSaves_ShouldKeepTheFieldForTheRefusal', async ({ mount, page }) => {
  const saved = gate();
  const scene = await stubDeckFilesPage(page, { answers: [{ held: saved.opened }] });
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);
  await part(page, IDS.rename).click();
  await part(page, IDS.nameInput).fill('reading-list.pdf');
  await part(page, IDS.nameInput).press('Enter');

  await page.keyboard.press('Escape');
  await part(page, IDS.renameCancel).click();
  await expect(part(page, IDS.nameInput)).toHaveCount(1);
  saved.release();

  await expect(part(page, IDS.nameError)).toHaveText('This deck already has reading-list.pdf.');
});

test('Rename_WhenItSavesAfterTheNoteIsEntered_ShouldLeaveTheFocusThere', async ({
  mount,
  page,
}) => {
  const saved = gate();
  const scene = await stubDeckFilesPage(page, { answers: [{ held: saved.opened }] });
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);
  await part(page, IDS.rename).click();
  await part(page, IDS.nameInput).fill('canvas.pdf');
  await part(page, IDS.nameInput).press('Enter');
  await part(page, IDS.note).focus();

  saved.release();

  await expect(part(page, IDS.nameInput)).toHaveCount(0);
  await expect(part(page, IDS.note)).toBeFocused();
});

test('Versions_ByAnAgent_ShouldSayForYouOrItsName', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  const version = { size: '1 MB', actor: 'Claude', actorKind: 'agent', atLabel: '2 min ago' };
  await page.route('**/files/df_Sample1', (route) =>
    route.fulfill({
      json: {
        file: scene.api.view().items[0],
        versions: [
          { ...version, number: 2, isMe: true, inUse: false },
          { ...version, number: 1, isMe: false, inUse: true },
        ],
      },
    }),
  );
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);

  await expect(part(page, IDS.version).nth(0)).toContainText('Claude, for you · 2 min ago');
  await expect(part(page, IDS.version).nth(1)).toContainText('Claude · 2 min ago');
  await expect(part(page, IDS.version).nth(1)).not.toContainText('for you');
});

test('Rename_ToATakenName_ShouldKeepTheFieldOpenWithTheMessage', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);
  await part(page, IDS.rename).click();
  await expect(part(page, IDS.nameInput)).toBeFocused();

  await part(page, IDS.nameInput).fill('reading-list.pdf');
  await part(page, IDS.renameSave).click();

  await expect(part(page, IDS.nameError)).toHaveText('This deck already has reading-list.pdf.');
  await expect(part(page, IDS.nameInput)).toHaveValue('reading-list.pdf');
  await expect(part(page, IDS.nameInput)).toBeFocused();

  // Esc leaves the field, not the window.
  await page.keyboard.press('Escape');
  await expect(part(page, IDS.nameInput)).toHaveCount(0);
  await expect(part(page, IDS.name)).toHaveText(FIRST);
  await expect(part(page, IDS.rename)).toBeFocused();

  await part(page, IDS.rename).click();
  await part(page, IDS.nameInput).fill('canvas.pdf');
  await part(page, IDS.nameInput).press('Enter');
  await expect(part(page, IDS.name)).toHaveText('canvas.pdf');
  await expect(part(page, IDS.rename)).toBeFocused();

  await part(page, IDS.rename).click();
  await part(page, IDS.renameCancel).click();
  await expect(part(page, IDS.rename)).toBeFocused();
});

test('Note_TypedJustBeforeEsc_ShouldBeSaved', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);
  await part(page, IDS.note).fill('One canvas per table.');

  await page.keyboard.press('Escape');

  await expect(page.getByTestId(IDS.dialog)).toHaveCount(0);
  expect(scene.api.view().items[0]!.note).toBe('One canvas per table.');
  expect(scene.api.writes).toEqual(['PUT /df_Sample1']);
});

test('Note_WhenTheFieldIsLeft_ShouldSaveOnceAndSaySaved', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);
  await part(page, IDS.note).fill('Print it on A3.');
  await expect(part(page, IDS.noteSaved)).toHaveCount(0);

  await part(page, IDS.note).blur();

  await expect(part(page, IDS.noteSaved)).toHaveText('Saved');
  await part(page, IDS.note).focus();
  await part(page, IDS.note).blur();
  await settle(page);
  expect(scene.api.writes).toEqual(['PUT /df_Sample1']);
});

test('Note_LeftByBackWhileItSaves_ShouldSendItOnce', async ({ mount, page }) => {
  const saved = gate();
  const scene = await stubDeckFilesPage(page, { answers: [{ held: saved.opened }] });
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);
  await part(page, IDS.note).fill('Print it');

  await page.getByTestId(IDS.back).click();
  await settle(page);
  await expect(detail(page)).toBeVisible();
  saved.release();

  await expect(page.getByTestId(IDS.list)).toBeVisible();
  expect(scene.api.writes).toEqual(['PUT /df_Sample1']);
});

test('Note_WhenTheSaveFails_ShouldKeepTheFileOpenWithTheMessage', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page, {
    answers: ['note_too_long', 'note_too_long'],
  });
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);
  await part(page, IDS.note).fill('Too long');

  await page.getByTestId(IDS.back).click();

  await expect(part(page, IDS.noteError)).toHaveText('A note can be 300 characters long.');
  await expect(part(page, IDS.note)).toHaveValue('Too long');
  await page.getByTestId(IDS.close).click();
  await expect.poll(() => scene.api.writes.length).toBe(2);
  await expect(part(page, IDS.note)).toHaveValue('Too long');
  // The third try is taken.
  await page.getByTestId(IDS.close).click();
  await expect(page.getByTestId(IDS.dialog)).toHaveCount(0);
});

test('FileDetail_WhenAnAgentChangesTheFile_ShouldShowItAndKeepTheTypedNote', async ({
  mount,
  page,
}) => {
  const scene = await stubDeckFilesPage(page);
  await mount(<DeckFilesHarness />, scene.route);
  await joined(scene);
  await openFirst(page);

  await elsewhere(page, scene, 'PUT', '', { note: 'From the agent' });
  pushed(scene);
  await expect(part(page, IDS.note)).toHaveValue('From the agent');

  await part(page, IDS.note).fill('Half typ');
  await elsewhere(page, scene, 'PUT', '', { name: 'renamed.pdf', note: 'Again' });
  await elsewhere(page, scene, 'POST', '/versions', 'second');
  pushed(scene);

  await expect(part(page, IDS.name)).toHaveText('renamed.pdf');
  await expect(part(page, IDS.version)).toHaveCount(2);
  await expect(part(page, IDS.note)).toHaveValue('Half typ');
});

for (const [size, use] of [
  ['360px', PHONE],
  ['320px', SMALL_PHONE],
] as const) {
  test.describe(size, () => {
    test.use(use);

    test(`FileDetail_WithALongNameAndThirtyVersions_ShouldScrollInTheWindow at ${size}`, async ({
      mount,
      page,
    }) => {
      const scene = await stubDeckFilesPage(page);
      for (let i = 2; i <= 30; i += 1) await elsewhere(page, scene, 'POST', '/versions', 'next');
      await elsewhere(page, scene, 'PUT', '', { name: `${'n'.repeat(116)}.pdf` });
      await mount(<DeckFilesHarness />, scene.route);
      await page.getByTestId(IDS.button).click();
      await page.getByTestId(IDS.rowOpen).first().click();
      await expect(part(page, IDS.version)).toHaveCount(30);
      await fontsLoaded(page);

      const dialog = page.getByTestId(IDS.dialog);
      expect(await dialog.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
      const last = part(page, IDS.versionUse).last();
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport({ ratio: 1 });
      await expectTouchSize(last);
      await expectTouchSize(part(page, IDS.slideRemove).first());
      await expectTouchSize(part(page, IDS.slideAdd));
      await expectNoSidewaysScroll(page);
      expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    });
  });
}

test('screenshot: a file’s window', async ({ mount, page }) => {
  const scene = await stubDeckFilesPage(page);
  await elsewhere(page, scene, 'POST', '/versions', 'second');
  await elsewhere(page, scene, 'PUT', '', { note: 'One canvas per table. Print it on A3.' });
  await mount(<DeckFilesHarness />, scene.route);
  await page.getByTestId(IDS.button).click();
  await page.getByTestId(IDS.rowOpen).first().click();
  await expect(part(page, IDS.version)).toHaveCount(2);
  await fontsLoaded(page);

  await expect(page.getByTestId(IDS.dialog)).toHaveScreenshot('file-window.png');
});

const UNREACHABLE = "Can't reach SlideWorks.";

test('Note_WhenTheSaveNeverAnswers_ShouldGiveUpAndLetTheWindowClose', async ({ mount, page }) => {
  await page.clock.install();
  const scene = await stubDeckFilesPage(page, { answers: [{ held: gate().opened }] });
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);
  await part(page, IDS.note).fill('One each');
  await page.keyboard.press('Escape');
  await expect.poll(() => scene.api.writes.length).toBe(1);

  await page.clock.fastForward(14_000);
  await expect(part(page, IDS.noteError)).toHaveCount(0);
  await page.clock.fastForward(1_000);

  await expect(part(page, IDS.noteError)).toHaveText(UNREACHABLE);
  await expect(part(page, IDS.note)).toHaveValue('One each');
  // The next close sends it again, and this one is answered.
  await page.getByTestId(IDS.close).click();
  await expect(page.getByTestId(IDS.dialog)).toHaveCount(0);
});

test('Rename_WhenTheSaveNeverAnswers_ShouldGiveUpAndKeepTheField', async ({ mount, page }) => {
  await page.clock.install();
  const scene = await stubDeckFilesPage(page, { answers: [{ held: gate().opened }] });
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);
  await part(page, IDS.rename).click();
  await part(page, IDS.nameInput).fill('canvas.pdf');
  await part(page, IDS.nameInput).press('Enter');
  await expect(part(page, IDS.renameSave)).toHaveText('Saving…');

  await page.clock.fastForward(15_000);

  await expect(part(page, IDS.nameError)).toHaveText(UNREACHABLE);
  await expect(part(page, IDS.renameSave)).toHaveText('Save');
  await page.getByTestId(IDS.back).click();
  await expect(page.getByTestId(IDS.list)).toBeVisible();
});

// Closing waits for a rename on its way, as for the note.
for (const leave of [IDS.back, IDS.close]) {
  test(`Rename_LeftBy ${leave} WhileItSaves, ShouldWaitForIt`, async ({ mount, page }) => {
    const saved = gate();
    const scene = await stubDeckFilesPage(page, { answers: [{ held: saved.opened }] });
    await mount(<DeckFilesHarness />, scene.route);
    await openFirst(page);
    await part(page, IDS.rename).click();
    await part(page, IDS.nameInput).fill('canvas.pdf');
    await part(page, IDS.nameInput).press('Enter');
    await expect(part(page, IDS.renameSave)).toHaveText('Saving…');

    await page.getByTestId(leave).click();
    await settle(page);
    await expect(detail(page)).toBeVisible();
    saved.release();

    await expect(detail(page)).toHaveCount(0);
    expect(scene.api.view().items.map((file) => file.name)).toContain('canvas.pdf');
  });
}

test('Rename_RefusedAfterBackIsPressed_ShouldStayAndSayWhy', async ({ mount, page }) => {
  const saved = gate();
  const scene = await stubDeckFilesPage(page, { answers: [{ held: saved.opened }] });
  await mount(<DeckFilesHarness />, scene.route);
  await openFirst(page);
  await part(page, IDS.rename).click();
  await part(page, IDS.nameInput).fill('reading-list.pdf');
  await part(page, IDS.nameInput).press('Enter');

  await page.getByTestId(IDS.back).click();
  saved.release();

  await expect(part(page, IDS.nameError)).toHaveText('This deck already has reading-list.pdf.');
  await settle(page);
  await expect(page.getByTestId(IDS.list)).toHaveCount(0);
});
