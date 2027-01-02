import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { Route, Routes } from 'react-router-dom';
import type { AudienceState } from '../../guest/audienceEvents';
import { GuestScreens } from '../../guest/GuestScreens';
import type { GuestView } from '../../guest/guestView';
import { expectEveryControlFits } from '../../guest/i18nFit';
import { GUEST_TEST_IDS } from '../../guest/testIds';
import type { AudienceStatus } from '../../guest/useAudience';
import { AppLanguageProvider } from '../../i18n/AppLanguage';
import { audienceState, guestView } from '../../test-support/fixtures/guestStates';
import { deckFiles } from '../../test-support/fixtures/screens';
import type { GuestFilesView } from '../types';
import { GUEST_FILE_TEST_IDS as FILES } from './testIds';

// The files on the Thanks for joining page, and in the lobby for a guest who was there (SW-569 C11).
const CODE = '482913';
const PHONE = { width: 360, height: 740 };
const SOME: GuestFilesView = deckFiles.guestFiles;
const NONE: GuestFilesView = { files: [], until: null };
const UNTIL = 'You can download these until 4 January.';
const FAILED = "Couldn't load the files.";
const PRIVACY = 'If the talk has files, this browser keeps an ID for 10 days';

test.use({ viewport: PHONE });

const noop = () => {};
const noListening = () => Promise.resolve();

const LIVE = audienceState({ room: null, activity: null });
const LIVE_WITH_FILES = { ...LIVE, files: deckFiles.audienceFiles };
const ENDED = guestView('ended').state;
const LOBBY = guestView('lobby').state;

const withFiles = (phase: 'lobby' | 'ended' | 'live'): GuestView => ({
  ...guestView(phase),
  hasFiles: true,
});

function screens({
  view,
  state = view.state,
  status = 'live',
  language = 'en',
  code = CODE,
}: {
  view: GuestView;
  state?: AudienceState;
  status?: AudienceStatus;
  language?: string;
  code?: string;
}) {
  return (
    <AppLanguageProvider segment={language}>
      <Routes location={`/${code}`}>
        <Route
          path="/:code"
          element={
            <GuestScreens
              view={view}
              state={state}
              status={status}
              onRetry={noop}
              setListening={noListening}
            />
          }
        />
      </Routes>
    </AppLanguageProvider>
  );
}

type Answer = GuestFilesView | 'fail' | Promise<GuestFilesView | 'fail'>;

// Answers the list reads in turn, the last answer for good, and keeps the path of each.
async function reads(page: Page, ...answers: Answer[]) {
  const asked: string[] = [];
  await page.route('**/api/join/*/files', async (route) => {
    asked.push(new URL(route.request().url()).pathname);
    const answer = await answers[Math.min(asked.length, answers.length) - 1]!;
    if (answer === 'fail') await route.abort('connectionrefused');
    else await route.fulfill({ json: answer });
  });
  return asked;
}

function held() {
  let release!: (answer: GuestFilesView | 'fail') => void;
  const answer = new Promise<GuestFilesView | 'fail'>((resolve) => (release = resolve));
  return { answer, release };
}

// A released answer has reached the page, and the page has had its turn to draw it.
async function arrived(page: Page, release: () => void) {
  const done = page.waitForEvent('requestfinished', (r) => r.url().endsWith('/files'));
  release();
  await done;
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r))));
}

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const openPrivacy = (page: Page) => page.getByTestId(GUEST_TEST_IDS.privacyOpen);

test('ended, has files → the Thanks page with the files and the last day under them', async ({
  mount,
  page,
}) => {
  const asked = await reads(page, SOME);
  await mount(screens({ view: withFiles('ended') }));
  await expect(page.getByTestId(FILES.row)).toHaveCount(1);
  await expect(page.getByTestId(GUEST_TEST_IDS.ended)).toContainText('You can close this page.');
  const row = (await page.getByTestId(FILES.row).boundingBox())!;
  const date = (await page.getByText(UNTIL).boundingBox())!;
  expect(date.y).toBeGreaterThanOrEqual(row.y + row.height);
  await expect(page.getByRole('status')).toHaveText('');
  await expect(page.getByTestId(FILES.retry)).toHaveCount(0);
  expect(asked).toEqual([`/en/api/join/${CODE}/files`]);
});

test('ended, has none → the Thanks page as today', async ({ mount, page }) => {
  const asked = await reads(page, NONE);
  await mount(screens({ view: withFiles('ended') }));
  await expect.poll(() => asked.length).toBe(1);
  await expect(page.getByTestId(GUEST_TEST_IDS.ended)).toBeVisible();
  await expect(page.getByTestId(FILES.list)).toHaveCount(0);
  await expect(page.getByTestId(FILES.retry)).toHaveCount(0);
  await expect(page.getByText(FAILED)).toHaveCount(0);
});

test('ended, the read fails → the Thanks page, says it once, with Try again', async ({
  mount,
  page,
}) => {
  await reads(page, 'fail');
  await mount(screens({ view: withFiles('ended') }));
  await expect(page.getByTestId(GUEST_TEST_IDS.ended)).toBeVisible();
  await expect(page.getByRole('status')).toHaveText(FAILED);
  await expect(page.getByText(FAILED)).toHaveCount(1);
  await expect(page.getByTestId(FILES.retry)).toHaveText('Try again');
});

test('lobby, has files → loading, then the Thanks page', async ({ mount, page }) => {
  const first = held();
  await reads(page, first.answer);
  await mount(screens({ view: withFiles('lobby') }));
  await expect(page.getByTestId(GUEST_TEST_IDS.loading)).toHaveText('Loading');
  await expect(page.getByTestId(GUEST_TEST_IDS.lobby)).toHaveCount(0);
  first.release(SOME);
  await expect(page.getByTestId(GUEST_TEST_IDS.ended)).toBeVisible();
  await expect(page.getByTestId(FILES.row)).toHaveCount(1);
  await expect(page.getByText(UNTIL)).toBeVisible();
  await expect(page.getByTestId(GUEST_TEST_IDS.loading)).toHaveCount(0);
});

test('lobby, has none, as after the 7 days → the lobby as today', async ({ mount, page }) => {
  const asked = await reads(page, NONE);
  await mount(screens({ view: withFiles('lobby') }));
  await expect(page.getByTestId(GUEST_TEST_IDS.lobby)).toBeVisible();
  expect(asked).toHaveLength(1);
  await expect(page.getByTestId(FILES.list)).toHaveCount(0);
  await expect(page.getByTestId(FILES.retry)).toHaveCount(0);
});

test('lobby, the read fails → the lobby with Try again under it, which brings the Thanks page', async ({
  mount,
  page,
}) => {
  await reads(page, 'fail', SOME);
  await mount(screens({ view: withFiles('lobby') }));
  await expect(page.getByRole('status')).toHaveText(FAILED);
  const lobby = (await page.getByTestId(GUEST_TEST_IDS.lobby).boundingBox())!;
  const retry = (await page.getByTestId(FILES.retry).boundingBox())!;
  expect(retry.y).toBeGreaterThanOrEqual(lobby.y + lobby.height);
  expect(retry.height).toBeGreaterThanOrEqual(44);
  await page.getByTestId(FILES.retry).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId(FILES.row)).toHaveCount(1);
  await expect(page.getByTestId(FILES.retry)).toHaveCount(0);
  await expect(page.locator('h1:focus, [data-testid="guest-files"]:focus')).toHaveCount(1);
});

test('a deck with no files makes no request, in the lobby or after the talk', async ({
  mount,
  page,
}) => {
  const asked = await reads(page, NONE);
  const component = await mount(screens({ view: guestView('lobby') }));
  await expect(page.getByTestId(GUEST_TEST_IDS.lobby)).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
  await component.update(screens({ view: guestView('ended') }));
  await expect(page.getByTestId(GUEST_TEST_IDS.ended)).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
  expect(asked).toEqual([]);
  // The collector hears the read of a deck that has files.
  await component.update(screens({ view: withFiles('lobby') }));
  await expect.poll(() => asked.length).toBe(1);
});

for (const [from, view] of [
  ['lobby', withFiles('lobby')],
  ['ended', withFiles('ended')],
] as const) {
  test(`a session going live moves a guest on the Thanks page (${from}) to the talk`, async ({
    mount,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);
    await reads(page, SOME);
    const component = await mount(screens({ view }));
    await page.getByTestId(FILES.get).focus();
    // The page reads the view again when a talk starts, so the live screens get the live view.
    await component.update(screens({ view: withFiles('live'), state: LIVE }));
    await expect(page.getByTestId(GUEST_TEST_IDS.joined)).toBeVisible();
    await expect(page.getByTestId(GUEST_TEST_IDS.ended)).toHaveCount(0);
    // Get went while it had the focus.
    await expect(page.locator('[data-guest-shell]')).toBeFocused();
    await page.clock.runFor(2100);
    await expect(page.getByTestId(GUEST_TEST_IDS.following)).toBeVisible();
    await expect(page.locator('[data-guest-shell]')).toBeFocused();
  });
}

test('focus goes to the heading once, and not again when the files arrive', async ({
  mount,
  page,
}) => {
  const first = held();
  await reads(page, first.answer);
  await mount(screens({ view: withFiles('ended') }));
  await expect(heading(page)).toBeFocused();
  await openPrivacy(page).focus();
  first.release(SOME);
  await expect(page.getByTestId(FILES.row)).toHaveCount(1);
  await expect(openPrivacy(page)).toBeFocused();
});

test('Try again pressed twice sends one request, keeps the focus, and a second failure is said again', async ({
  mount,
  page,
}) => {
  const second = held();
  const asked = await reads(page, 'fail', second.answer, SOME);
  await mount(screens({ view: withFiles('ended') }));
  const retry = page.getByTestId(FILES.retry);
  await retry.focus();
  await page.keyboard.press('Enter');
  await expect(retry).toHaveAttribute('aria-disabled', 'true');
  await expect(page.getByRole('status')).toHaveText('');
  await page.keyboard.press('Enter');
  await expect(retry).toBeFocused();
  await arrived(page, () => second.release(NONE));
  expect(asked).toHaveLength(2);
  // Nothing to show after all: the button goes, and its focus goes to the heading.
  await expect(retry).toHaveCount(0);
  await expect(heading(page)).toBeFocused();
});

test('a failed Try again says so again; one that works puts the focus on the files', async ({
  mount,
  page,
}) => {
  const second = held();
  await reads(page, 'fail', second.answer, SOME);
  await mount(screens({ view: withFiles('ended') }));
  const retry = page.getByTestId(FILES.retry);
  await retry.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('');
  second.release('fail');
  await expect(page.getByRole('status')).toHaveText(FAILED);
  await expect(retry).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId(FILES.row)).toHaveCount(1);
  await expect(page.getByTestId(FILES.list)).toBeFocused();
});

test('the talk ends while the phone is offline, then it comes back → the files', async ({
  mount,
  page,
}) => {
  const asked = await reads(page, SOME);
  const view = withFiles('live');
  const component = await mount(screens({ view, state: LIVE_WITH_FILES }));
  await component.update(screens({ view, state: LIVE_WITH_FILES, status: 'offline' }));
  await expect(page.getByTestId(GUEST_TEST_IDS.offline)).toBeVisible();
  expect(asked).toEqual([]);
  await component.update(screens({ view, state: ENDED, status: 'live' }));
  await expect(page.getByTestId(FILES.row)).toHaveCount(1);
  expect(asked).toHaveLength(1);
});

test('files added during the talk, hasFiles unset → they are read, and the privacy sheet says so', async ({
  mount,
  page,
}) => {
  const asked = await reads(page, SOME);
  const view = guestView('live');
  const component = await mount(screens({ view, state: LIVE_WITH_FILES }));
  await openPrivacy(page).click();
  await expect(page.getByTestId(GUEST_TEST_IDS.privacySheet)).toContainText(PRIVACY);
  await page.getByTestId(GUEST_TEST_IDS.privacyClose).click();
  await component.update(screens({ view, state: ENDED }));
  await expect(page.getByTestId(FILES.row)).toHaveCount(1);
  expect(asked).toHaveLength(1);
  await openPrivacy(page).click();
  await expect(page.getByTestId(GUEST_TEST_IDS.privacySheet)).toContainText(PRIVACY);
});

test('the privacy line shows with hasFiles and not without', async ({ mount, page }) => {
  await reads(page, NONE);
  const component = await mount(screens({ view: guestView('lobby') }));
  await openPrivacy(page).click();
  const sheet = page.getByTestId(GUEST_TEST_IDS.privacySheet);
  await expect(sheet.locator('li')).toHaveCount(6);
  await component.update(screens({ view: withFiles('lobby') }));
  await expect(sheet.locator('li')).toHaveCount(7);
  await expect(sheet).toContainText(PRIVACY);
});

test('the page language changes while the first answer is out → the date is in the new one', async ({
  mount,
  page,
}) => {
  const english = held();
  const asked = await reads(page, english.answer, { ...SOME, until: '4. Januar' });
  const view = withFiles('ended');
  const component = await mount(screens({ view }));
  await expect.poll(() => asked.length).toBe(1);
  await component.update(screens({ view, language: 'de' }));
  await expect(page.getByTestId(FILES.list)).toContainText('4. Januar');
  await arrived(page, () => english.release(SOME));
  await expect(page.getByTestId(FILES.list)).toContainText('4. Januar');
  await expect(page.getByTestId(FILES.list)).not.toContainText('4 January');
  expect(asked).toEqual([`/en/api/join/${CODE}/files`, `/de/api/join/${CODE}/files`]);
});

test('an answer for an earlier talk is dropped', async ({ mount, page }) => {
  const old = held();
  const asked = await reads(page, old.answer, NONE);
  const view = withFiles('ended');
  const component = await mount(screens({ view }));
  await expect.poll(() => asked.length).toBe(1);
  await component.update(screens({ view, state: LIVE }));
  await component.update(screens({ view, state: ENDED }));
  await expect.poll(() => asked.length).toBe(2);
  await arrived(page, () => old.release(SOME));
  await expect(page.getByTestId(GUEST_TEST_IDS.ended)).toBeVisible();
  await expect(page.getByTestId(FILES.list)).toHaveCount(0);
});

test('an answer for another code is dropped', async ({ mount, page }) => {
  const old = held();
  const asked = await reads(page, old.answer, NONE);
  const view = withFiles('ended');
  const component = await mount(screens({ view }));
  await expect.poll(() => asked.length).toBe(1);
  await component.update(screens({ view, code: '135790' }));
  await expect.poll(() => asked.length).toBe(2);
  await arrived(page, () => old.release(SOME));
  await expect(page.getByTestId(FILES.list)).toHaveCount(0);
});

test('from the Thanks page back to the lobby, the files stay up while they are read again', async ({
  mount,
  page,
}) => {
  const second = held();
  const asked = await reads(page, SOME, second.answer);
  const view = withFiles('ended');
  const component = await mount(screens({ view }));
  await page.getByTestId(FILES.get).focus();
  await component.update(screens({ view, state: LOBBY }));
  await expect.poll(() => asked.length).toBe(2);
  await expect(page.getByTestId(FILES.get)).toBeFocused();
  await arrived(page, () => second.release(SOME));
  await expect(page.getByTestId(FILES.get)).toBeFocused();
});

const LONG = `${'a'.repeat(116)}.pdf`;
const TWENTY: GuestFilesView = {
  files: Array.from({ length: 20 }, (_, i) => ({
    id: `df_${i}`,
    name: i === 0 ? LONG : `handout-${i}.pdf`,
    kind: 'PDF',
    size: '1.2 MB',
  })),
  until: '4 January',
};

for (const language of ['en', 'th', 'de']) {
  test(`320 px at 200 % text, 20 files and a 120-character name, in ${language} → all fits`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    const asked = await reads(page, TWENTY);
    await mount(screens({ view: withFiles('ended'), language }));
    await expect(page.getByTestId(FILES.row)).toHaveCount(20);
    expect(LONG).toHaveLength(120);
    expect(asked).toHaveLength(1);
    await expectEveryControlFits(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test(`320 px at 200 % text, a failed read in the lobby, in ${language} → all fits`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    await reads(page, 'fail');
    await mount(screens({ view: withFiles('lobby'), language }));
    await expect(page.getByTestId(FILES.retry)).toBeVisible();
    await expectEveryControlFits(page);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

const TWO: GuestFilesView = {
  files: [
    { id: 'df_1', name: 'exercise-4-business-model.pdf', kind: 'PDF', size: '1.2 MB' },
    { id: 'df_2', name: 'reading-list.pdf', kind: 'PDF', size: '210 KB' },
  ],
  until: '4 January',
};

test('a phone that drops back from the Thanks page to the lobby, hasFiles unset, keeps its files', async ({
  mount,
  page,
}) => {
  const second = held();
  const asked = await reads(page, TWO, second.answer);
  const view = guestView('live');
  const component = await mount(screens({ view, state: LIVE_WITH_FILES }));
  await component.update(screens({ view, state: ENDED }));
  await expect(page.getByTestId(FILES.row)).toHaveCount(2);
  await component.update(screens({ view, state: LOBBY }));
  await expect.poll(() => asked.length).toBe(2);
  await expect(page.getByTestId(FILES.row)).toHaveCount(2);
  await arrived(page, () => second.release(TWO));
  await expect(page.getByTestId(FILES.row)).toHaveCount(2);
  await expect(page.getByTestId(GUEST_TEST_IDS.lobby)).toHaveCount(0);
});

test('a phone that had files and slept through the end reads them in the lobby', async ({
  mount,
  page,
}) => {
  const asked = await reads(page, TWO);
  const view = guestView('live');
  const component = await mount(screens({ view, state: LIVE_WITH_FILES }));
  await component.update(screens({ view, state: LOBBY }));
  await expect(page.getByTestId(FILES.row)).toHaveCount(2);
  expect(asked).toHaveLength(1);
});

test('a phone that had no files, hasFiles unset, makes no request back in the lobby', async ({
  mount,
  page,
}) => {
  const asked = await reads(page, NONE);
  const view = guestView('live');
  const component = await mount(screens({ view, state: LIVE }));
  await component.update(screens({ view, state: LOBBY }));
  await expect(page.getByTestId(GUEST_TEST_IDS.lobby)).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
  expect(asked).toEqual([]);
  // The collector hears the read of a deck that has files.
  await component.update(screens({ view: withFiles('lobby') }));
  await expect.poll(() => asked.length).toBe(1);
});

// The screen that follows Loading in the lobby: the Thanks page, or the lobby when there is nothing to show.
for (const [screen, answer, id] of [
  ['the Thanks page', SOME, GUEST_TEST_IDS.ended],
  ['the lobby', NONE, GUEST_TEST_IDS.lobby],
] as const) {
  test(`${screen} arriving under the open privacy sheet leaves the focus there, and Escape closes it`, async ({
    mount,
    page,
  }) => {
    const first = held();
    await reads(page, first.answer);
    await mount(screens({ view: withFiles('lobby') }));
    await openPrivacy(page).click();
    await expect(page.getByTestId(GUEST_TEST_IDS.privacyClose)).toBeFocused();
    first.release(answer);
    await expect(page.getByTestId(id)).toBeVisible();
    await expect(page.getByTestId(GUEST_TEST_IDS.privacyClose)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId(GUEST_TEST_IDS.privacySheet)).toHaveCount(0);
    await expect(openPrivacy(page)).toBeFocused();
  });

  test(`${screen} arriving with no sheet open puts the focus on its heading`, async ({
    mount,
    page,
  }) => {
    await reads(page, answer);
    await mount(screens({ view: withFiles('lobby') }));
    await expect(page.getByTestId(id)).toBeVisible();
    await expect(heading(page)).toBeFocused();
  });
}

test('screenshot: thanks for joining with files', async ({ mount, page }) => {
  await reads(page, TWO);
  await mount(screens({ view: withFiles('ended') }));
  await expect(page.getByTestId(FILES.row)).toHaveCount(2);
  await expect(page).toHaveScreenshot('guest-thanks-files.png');
});

test('screenshot: lobby when the files could not be read', async ({ mount, page }) => {
  await reads(page, 'fail');
  await mount(screens({ view: withFiles('lobby') }));
  await expect(page.getByTestId(FILES.retry)).toBeVisible();
  await expect(page).toHaveScreenshot('guest-lobby-files-failed.png');
});
