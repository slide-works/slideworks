import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { settle } from '../../test-support/gate';
import {
  answers,
  ENTRIES_SLIDE,
  rankedWords,
  stubOpenEntries,
} from '../../test-support/stubOpenEntries';
import type { ControlEntry, OpenResponseKind } from '../types';
import { OpenResponseControlLive } from './OpenResponseControlLive';
import { PresenterOpenPanel } from './PresenterOpenPanel';
import { OPEN_PRESENTER_IDS as IDS } from './testIds';

// A word's number is its rank: a press must hide the word aimed at, however the ranking changes (SW-2186).

const DECK = 'deck-panel';

async function mountPanel(
  page: Page,
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  kind: OpenResponseKind,
  entries: ControlEntry[],
) {
  const stub = await stubOpenEntries(page, kind, entries);
  await mount(
    <div className="bg-slate-950 text-slate-100">
      <OpenResponseControlLive deckId={DECK} slide={ENTRIES_SLIDE}>
        <PresenterOpenPanel deckId={DECK} />
      </OpenResponseControlLive>
    </div>,
  );
  await expect(rows(page)).toHaveCount(entries.length);
  return stub;
}

const rows = (page: Page) => page.getByRole('list', { name: 'Entries' }).getByRole('listitem');
const before = () => rankedWords('apple', 'banana');
const after = () => rankedWords('banana', 'apple');
const hide = (page: Page, text: string) => page.getByRole('button', { name: `Hide ${text}` });

test('a word hidden after the ranking changed sends its text and the round', async ({
  mount,
  page,
}) => {
  const stub = await mountPanel(page, mount, 'word-cloud', before());
  stub.set(after());
  await expect(rows(page)).toHaveText([/banana/, /apple/]);

  await hide(page, 'apple').click();

  await expect(page.getByRole('button', { name: 'Restore apple' })).toBeVisible();
  expect(stub.changes).toEqual([
    { number: 2, action: 'hide', body: { round: 'round_1', text: 'apple' } },
  ]);
});

test('rows stay in place under the mouse and take the new order when it leaves', async ({
  mount,
  page,
}) => {
  const stub = await mountPanel(page, mount, 'word-cloud', before());
  await hide(page, 'apple').hover();

  stub.set(after());
  // The new counts show in the rows' old places.
  await expect(rows(page)).toHaveText([/apple.*1/, /banana.*2/]);
  await page.mouse.down();
  await page.mouse.up();

  await expect(page.getByRole('button', { name: 'Restore apple' })).toBeVisible();
  expect(stub.changes.map((change) => change.body)).toEqual([{ round: 'round_1', text: 'apple' }]);
  await page.mouse.move(0, 0);
  await expect(rows(page)).toHaveText([/banana/, /apple/]);
});

test('new entries still arrive after a clicked Hide', async ({ mount, page }) => {
  const stub = await mountPanel(page, mount, 'word-cloud', before());
  await hide(page, 'apple').click();
  const toggle = page.getByRole('button', { name: 'Restore apple' });
  await expect(toggle).toBeFocused();
  await page.mouse.move(0, 0);

  stub.set(rankedWords('apple', 'banana', 'cherry'));

  await expect(rows(page)).toHaveCount(3);
});

test('H hides the focused word after the ranking changed', async ({ mount, page }) => {
  const stub = await mountPanel(page, mount, 'word-cloud', before());
  await hide(page, 'apple').focus();
  stub.set(after());
  // Keyboard focus holds the rows; the count shows the new ranking has arrived.
  await expect(rows(page)).toHaveText([/apple.*1/, /banana.*2/]);

  await page.keyboard.press('h');

  await expect(page.getByRole('button', { name: 'Restore apple' })).toBeFocused();
  expect(stub.changes).toEqual([
    { number: 2, action: 'hide', body: { round: 'round_1', text: 'apple' } },
  ]);
});

test('an answer goes by its number and round, with no text', async ({ mount, page }) => {
  const stub = await mountPanel(page, mount, 'open-text', answers(2));

  await page.getByTestId(IDS.hide(2)).click();

  await expect(page.getByTestId(IDS.restore(2))).toBeVisible();
  expect(stub.changes).toEqual([{ number: 2, action: 'hide', body: { round: 'round_1' } }]);
});

test('a hide refused for an old round says so and reads the list again', async ({
  mount,
  page,
}) => {
  const stub = await mountPanel(page, mount, 'word-cloud', before());
  await settle(page);
  const reads = stub.reads;
  stub.refuseChange();

  await hide(page, 'apple').click();

  await expect(page.getByTestId(IDS.error)).toHaveText('That changed on another screen.');
  await expect.poll(() => stub.reads).toBeGreaterThan(reads);
  await expect(hide(page, 'apple')).toBeVisible();
});

test('words that differ only in a final sigma keep their own rows', async ({ mount, page }) => {
  const stub = await mountPanel(page, mount, 'word-cloud', rankedWords('ΦΩΣ', 'φως'));
  // Exact: a role's name otherwise matches whatever the case.
  const toggle = page.getByRole('button', { name: 'Hide ΦΩΣ', exact: true });
  await toggle.hover();
  await expect(rows(page)).toHaveText([/ΦΩΣ/, /φως/]);

  await page.mouse.down();
  await page.mouse.up();

  await expect(page.getByRole('button', { name: 'Restore ΦΩΣ', exact: true })).toBeVisible();
  expect(stub.changes.map((change) => change.body)).toEqual([{ round: 'round_1', text: 'ΦΩΣ' }]);
});

test('Tab into the list holds the rows, and Enter on Hide keeps them held', async ({
  mount,
  page,
}) => {
  const stub = await mountPanel(page, mount, 'word-cloud', before());
  await page.getByTestId(IDS.panel).focus();
  await page.keyboard.press('Tab');
  await expect(hide(page, 'apple')).toBeFocused();

  stub.set(rankedWords('banana', 'apple', 'cherry'));
  await expect(page.getByTestId(IDS.guests)).toContainText('3');
  await expect(rows(page)).toHaveText([/apple/, /banana/]);
  await page.keyboard.press('Enter');

  await expect(page.getByRole('button', { name: 'Restore apple' })).toBeFocused();
  await expect(rows(page)).toHaveText([/apple/, /banana/]);
});

test('a round that changes while the list is held shows only its own words', async ({
  mount,
  page,
}) => {
  const stub = await mountPanel(page, mount, 'word-cloud', before());
  await hide(page, 'apple').hover();

  stub.set(rankedWords('cherry', 'damson'), 2);

  await expect(rows(page)).toHaveText([/cherry/, /damson/]);
});

test('a hide of an entry that has gone says so', async ({ mount, page }) => {
  const stub = await mountPanel(page, mount, 'word-cloud', before());
  stub.refuseChange(404, 'no_entry');

  await hide(page, 'apple').click();

  await expect(page.getByTestId(IDS.error)).toHaveText('That entry is no longer there.');
});

// Safari doesn't focus a button that is tapped. Stopping the mouse's default does the same here.
const likeSafari = (page: Page) =>
  page.evaluate(() => document.addEventListener('mousedown', (e) => e.preventDefault(), true));

test.describe('a finger on the list', () => {
  test.use({ hasTouch: true });

  test('new entries still arrive after a Hide that left no focus, as in Safari', async ({
    mount,
    page,
  }) => {
    const stub = await mountPanel(page, mount, 'word-cloud', before());
    await likeSafari(page);
    await hide(page, 'apple').click();
    // Focus is put on the button once the reply is in.
    await expect(page.getByRole('button', { name: 'Restore apple' })).toBeFocused();
    await page.mouse.move(0, 0);

    stub.set(rankedWords('apple', 'banana', 'cherry'));

    await expect(rows(page)).toHaveCount(3);
  });

  test('new entries still arrive after Cmd+Tab away and back from a clicked Hide', async ({
    mount,
    page,
  }) => {
    const stub = await mountPanel(page, mount, 'word-cloud', before());
    await likeSafari(page);
    await hide(page, 'apple').click();
    const used = page.getByRole('button', { name: 'Restore apple' });
    await expect(used).toBeFocused();
    await page.mouse.move(0, 0);

    // The window gives focus back to the button it left.
    await page.keyboard.press('Meta');
    await used.evaluate((button: HTMLElement) => {
      button.blur();
      button.focus();
    });
    expect(await used.evaluate((button) => button.matches(':focus-visible'))).toBe(true);
    stub.set(rankedWords('apple', 'banana', 'cherry'));

    await expect(rows(page)).toHaveCount(3);
  });

  test('a tap on a row that just moved sends nothing, and the next tap works', async ({
    mount,
    page,
  }) => {
    await page.clock.install({ time: 0 });
    const stub = await mountPanel(page, mount, 'word-cloud', before());
    await page.clock.runFor(600);
    await page.clock.pauseAt((await page.evaluate(() => performance.now())) + 1_000);
    const box = (await hide(page, 'apple').boundingBox())!;

    stub.set(after());
    await expect(rows(page)).toHaveText([/banana/, /apple/]);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await page.clock.runFor(100);
    expect(stub.changes).toEqual([]);

    // The row aimed at is a place lower, far enough from the first tap that the two are not a double one.
    await page.clock.runFor(1_100);
    await page.clock.resume();
    await hide(page, 'apple').tap();
    await expect(page.getByRole('button', { name: 'Restore apple' })).toBeVisible();
    expect(stub.changes.map((change) => change.body)).toEqual([
      { round: 'round_1', text: 'apple' },
    ]);
  });
});
