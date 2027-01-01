import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../AppRoutes';
import { adminBackups, adminDirectory, me } from '../test-support/fixtures/screens';
import { adminSpeech } from '../test-support/fixtures/adminSpeech';
import { translationLogTalk } from '../test-support/fixtures/translationLogTalk';
import { expectNoSidewaysScroll, fontsLoaded, PHONE, SMALL_PHONE } from '../test-support/phone';
import { openRoute } from '../test-support/phoneRoutes';
import { stubApi } from '../test-support/stubApi';
import { RecentBackups } from './backups/RecentBackups';
import { RecentSyncs } from './directory/RecentSyncs';
import { CleanupTable } from './speech/CleanupTable';
import { LatencyTable } from './speech/LatencyTable';
import { ModelManifest } from './speech/ModelManifest';
import { ADMIN_SPEECH_TEST_IDS as SPEECH } from './speech/testIds';
import { TalkTable } from './translations/log/talk/TalkTable';
import { TRANSLATION_LOG_TALK_TEST_IDS as TALK } from './translations/log/talk/testIds';

const LONG = 'sherpa-onnx-streaming-zipformer-multi-zh-hans-2023-12-12';
const done = async () => true;

test.use(PHONE);

test('SpeechModels_OnAPhone_ShouldPutEachNameOnItsOwnLine', async ({ mount, page }) => {
  const models = adminSpeech().models.map((model, index) => ({
    ...model,
    id: `${LONG}-${index}`,
  }));
  await mount(<ModelManifest models={models} busy={false} onMakeActive={done} onRemove={done} />);
  await fontsLoaded(page);

  for (const { viewport } of [PHONE, SMALL_PHONE]) {
    await page.setViewportSize(viewport);
    for (const row of await page.getByTestId(SPEECH.modelRow).all()) {
      const name = (await row.locator('span').first().boundingBox())!;
      expect(name.width).toBeGreaterThanOrEqual(200);
      const remove = (await row.getByTestId(SPEECH.remove).boundingBox())!;
      expect(remove.y).toBeGreaterThanOrEqual(name.y + name.height);
    }
    await expectNoSidewaysScroll(page);
  }
});

const left = async (cell: Locator) => (await cell.boundingBox())!.x;

async function expectPinnedColumn(page: Page, label: string) {
  await fontsLoaded(page);
  const box = page.getByRole('region', { name: label, exact: true });
  await expect(box).toHaveAttribute('tabindex', '0');
  const head = box.locator('thead th').first();
  const cell = box.locator('tbody tr > :first-child').first();
  const other = box.locator('tbody tr > :nth-child(2)').first();
  const before = { head: await left(head), cell: await left(cell), other: await left(other) };

  await box.evaluate((element) => (element.scrollLeft = element.scrollWidth));

  expect(await left(other)).toBeLessThan(before.other - 20);
  expect(await left(head)).toBeCloseTo(before.head, 0);
  expect(await left(cell)).toBeCloseTo(before.cell, 0);
  // Solid, and drawn over what slides under it.
  for (const pinned of [head, cell]) {
    await expect(pinned).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(pinned).not.toHaveCSS('box-shadow', 'none');
    expect(
      await pinned.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      }),
    ).toBe(true);
  }
  // It leaves room for the rest.
  const share = (await cell.boundingBox())!.width / (await box.boundingBox())!.width;
  expect(share).toBeLessThanOrEqual(label === 'Talk lines' ? 0.4 : 0.6);
}

test.describe('WideTable_WhenScrolledSideways_ShouldKeepItsFirstColumn', () => {
  test('latency', async ({ mount, page }) => {
    const rows = adminSpeech().latency.map((row) => ({ ...row, sttModelId: LONG }));
    await mount(<LatencyTable rows={rows} windowLabel="Last 30 days" />);
    await expectPinnedColumn(page, 'Latency table');
  });

  test('cleanup', async ({ mount, page }) => {
    await mount(<CleanupTable rows={adminSpeech().cleanup} />);
    await expectPinnedColumn(page, 'Cleanup table');
  });

  test('recent syncs', async ({ mount, page }) => {
    await mount(<RecentSyncs runs={adminDirectory.runs} />);
    await expectPinnedColumn(page, 'Recent syncs');
  });

  test('recent backups', async ({ mount, page }) => {
    await mount(<RecentBackups runs={adminBackups.runs} />);
    await expectPinnedColumn(page, 'Recent backups');
  });

  test('talk log', async ({ mount, page }) => {
    await mount(<TalkTable view={translationLogTalk()} showModels />);
    await expectPinnedColumn(page, 'Talk lines');
  });
});

test('TalkLog_WhenTheDeckTitleHasNoSpaces_ShouldFitThePhone', async ({ mount, page }) => {
  const view = { ...translationLogTalk(), deckTitle: 'Quarterly'.repeat(12) };
  await stubApi(page, { '/api/me': { json: { ...me, isAdmin: true, pendingRequests: 3 } } });
  await page.route('**/api/admin/translation-log/*', (call) => call.fulfill({ json: view }));
  await mount(<AppRoutes />, {
    hooksConfig: { route: `/admin/translations/log/${view.runId}` },
  });
  await expect(page.getByTestId(TALK.title)).toHaveText(view.deckTitle);
  await fontsLoaded(page);

  for (const { viewport } of [PHONE, SMALL_PHONE]) {
    await page.setViewportSize(viewport);
    await expectNoSidewaysScroll(page);
  }
});

// The directory page inside the app's shell, with more syncs than the screen holds.
const openSyncs = async (mount: Parameters<typeof openRoute>[0], page: Page): Promise<Locator> => {
  const runs = Array.from(
    { length: 30 },
    (_, i) => adminDirectory.runs[i % adminDirectory.runs.length],
  );
  await openRoute(mount, page, '/admin/directory', 360, false, () =>
    stubApi(page, {
      '/api/admin/directory': { json: { ...adminDirectory, state: 'ok', name: 'Example', runs } },
    }),
  );
  const box = page.getByRole('region', { name: 'Recent syncs', exact: true });
  await expect(box).toHaveAttribute('tabindex', '0');
  await fontsLoaded(page);
  return box;
};

// Whether what is drawn at the middle of `locator` belongs to it.
const onTop = (locator: Locator) =>
  locator.evaluate((el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  });

test('PinnedColumn_WhenTheMenuIsOpen_ShouldStayUnderIt', async ({ mount, page }) => {
  const box = await openSyncs(mount, page);
  await page.getByTestId('user-menu-button').tap();
  const panel = page.getByTestId('user-menu-panel');
  const column = (await box.locator('tbody tr > :first-child').first().boundingBox())!;
  const profile = panel.getByTestId('user-menu-profile');
  const signOut = panel.getByTestId('user-menu-signout');
  // The table reaches under the menu.
  expect((await box.boundingBox())!.y).toBeLessThan((await signOut.boundingBox())!.y);
  expect(column.x).toBeLessThan((await panel.boundingBox())!.x + 100);

  for (const item of [profile, signOut]) {
    // Over the words, where the column would be drawn.
    expect(
      await item.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const { x, y, height } = range.getBoundingClientRect();
        return el.contains(document.elementFromPoint(x + 2, y + height / 2));
      }),
    ).toBe(true);
    expect(await onTop(item)).toBe(true);
  }
  await profile.tap();
  await expect(page.getByTestId('location')).toHaveText('/profile');
});

test('PinnedColumn_WhenScrolledDown_ShouldStayUnderTheTopBar', async ({ mount, page }) => {
  const box = await openSyncs(mount, page);
  const logo = page.getByRole('banner').getByRole('link', { name: 'SlideWorks' });
  const at = (await logo.boundingBox())!;
  const cell = box.locator('tbody tr > :first-child').nth(6);
  await cell.evaluate((el, y) => window.scrollBy(0, el.getBoundingClientRect().top - y), at.y - 4);
  expect((await cell.boundingBox())!.y).toBeLessThan(at.y + at.height / 2);

  expect(await onTop(logo)).toBe(true);
});

test('PinnedColumn_WhenANameHasNowhereToBreak_ShouldLeaveRoomForTheRest', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(SMALL_PHONE.viewport);
  const name = 'x'.repeat(60);
  const rows = adminSpeech().cleanup.map((row, i) => ({ ...row, modelId: `${name}${i}` }));
  await mount(<CleanupTable rows={rows} />);
  await fontsLoaded(page);
  const box = page.getByRole('region', { name: 'Cleanup table', exact: true });
  const cell = box.locator('tbody tr > :first-child').first();

  const share = (await cell.boundingBox())!.width / (await box.boundingBox())!.width;
  expect(share).toBeLessThanOrEqual(0.6);
  expect(share).toBeGreaterThanOrEqual(0.4);
  // All of the name is drawn, on several lines.
  expect(await cell.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  expect((await cell.boundingBox())!.height).toBeGreaterThan(50);
});
