import { test, expect } from '@playwright/experimental-ct-react';
import { JoinProvider } from '../slides/JoinContext';
import { guestView, readingIn } from '../test-support/fixtures/guestStates';
import { deckPlay } from '../test-support/fixtures/screens';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { ReadingIn } from './ReadingIn';
import type { LiveView } from './liveView';

const counts = readingIn().counts!;
const idle: LiveView = {
  sessionId: null,
  code: deckPlay.join.code,
  codeLabel: deckPlay.join.codeLabel,
  joinUrl: deckPlay.join.joinUrl,
  hostLabel: deckPlay.join.hostLabel,
  live: false,
  joinedCount: 0,
  joinBar: false,
  captions: false,
  screenCaptions: { language: null, languages: [] },
  readingIn: null,
};
const open: LiveView = { ...idle, sessionId: 'session-1', live: true, readingIn: counts };

const group = (page: import('playwright/test').Page) => page.getByTestId('reading-in');
const entries = (page: import('playwright/test').Page) => page.getByTestId('reading-in-count');

async function stubLive(page: import('playwright/test').Page, view: LiveView) {
  await page.route(`**/api/decks/${deckPlay.id}/live`, (route) => route.fulfill({ json: view }));
  return stubDeckHub(page, { audience: { state: guestView('live').state } });
}

function counter(live: boolean) {
  return (
    <JoinProvider deckId={deckPlay.id} join={{ ...deckPlay.join, live }} owner>
      <ReadingIn />
    </JoinProvider>
  );
}

test("ReadingIn shows each language's short name and count from the live view", async ({
  mount,
  page,
}) => {
  await stubLive(page, open);
  await mount(counter(true));

  await expect(group(page)).toContainText('Reading in');
  await expect(entries(page)).toHaveText(['EN 31', 'ไทย 9', '日本語 5', 'ES 2']);
  await expect(page.getByTestId('reading-in-more').filter({ visible: true })).toHaveCount(0);
  await expect(group(page)).toHaveAttribute(
    'aria-label',
    'Reading in: English 31, Thai 9 (4 listening), Japanese 5 (1 listening), Spanish 2',
  );
});

test('ReadingIn follows readingIn events from WatchAudience', async ({ mount, page }) => {
  const hub = await stubLive(page, {
    ...open,
    readingIn: [{ code: 'en', count: 3, listeners: 0 }],
  });
  await mount(counter(true));
  await expect(entries(page)).toHaveText(['EN 3']);
  await expect.poll(() => hub.watches).toEqual([deckPlay.id]);

  hub.pushAudienceEvent(readingIn());

  await expect(entries(page)).toHaveText(['EN 31', 'ไทย 9', '日本語 5', 'ES 2']);
});

test('ReadingIn hides when counts become null', async ({ mount, page }) => {
  const hub = await stubLive(page, open);
  await mount(counter(true));
  await expect(group(page)).toBeVisible();
  await expect.poll(() => hub.watches).toEqual([deckPlay.id]);

  hub.pushAudienceEvent(readingIn(null));

  await expect(group(page)).toHaveCount(0);
});

test('ReadingIn collapses languages past four into +n and names them all in its label', async ({
  mount,
  page,
}) => {
  await stubLive(page, {
    ...open,
    readingIn: [
      ...counts,
      { code: 'fr', count: 4, listeners: 0 },
      { code: 'xx', count: 1, listeners: 0 },
    ],
  });
  await mount(counter(true));

  await expect(entries(page)).toHaveText(['EN 31', 'ไทย 9', '日本語 5', 'ES 2']);
  // The compact form's +n is in the page too, drawn only in a narrow presenter top bar (D17).
  await expect(page.getByTestId('reading-in-more').filter({ visible: true })).toHaveText('+2');
  await expect(group(page)).toHaveAttribute(
    'aria-label',
    'Reading in: English 31, Thai 9 (4 listening), Japanese 5 (1 listening), Spanish 2, French 4, xx 1',
  );
});

test('ReadingIn draws nothing when the deck is not live', async ({ mount, page }) => {
  await stubLive(page, { ...idle, readingIn: counts });
  await mount(counter(false));

  await expect(page.getByTestId('live-chip')).toHaveCount(0);
  await expect(group(page)).toHaveCount(0);
});

test('ReadingIn_WhenThaiGuestsListen_ShouldShowHeadphoneCount', async ({ mount, page }) => {
  await stubLive(page, open);
  await mount(counter(true));

  await expect(entries(page)).toHaveText(['EN 31', 'ไทย 9', '日本語 5', 'ES 2']);
  const listeners = page.getByTestId('reading-in-listeners');
  await expect(listeners).toHaveText(['4', '1']);
  // Thai (4) and Japanese (1) are the entries with listeners; the label names which.
  await expect(group(page)).toHaveAttribute('aria-label', /Thai 9 \(4 listening\)/);
});

test('ReadingIn_WhenNoListeners_ShouldShowNoHeadphones', async ({ mount, page }) => {
  await stubLive(page, {
    ...open,
    readingIn: [{ code: 'th', count: 9, listeners: 0 }],
  });
  await mount(counter(true));

  await expect(entries(page)).toHaveText(['ไทย 9']);
  await expect(page.getByTestId('reading-in-listeners')).toHaveCount(0);
  await expect(group(page)).toHaveAttribute('aria-label', 'Reading in: Thai 9');
});

test('ReadingIn_WhenListening_ShouldSayItInTheLabel', async ({ mount, page }) => {
  await stubLive(page, open);
  await mount(counter(true));

  await expect(group(page)).toHaveAttribute(
    'aria-label',
    'Reading in: English 31, Thai 9 (4 listening), Japanese 5 (1 listening), Spanish 2',
  );
});
