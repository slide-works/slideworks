import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { CAPTIONS_TEST_IDS } from '../captions/testIds';
import { sampleDeck } from '../test-support/fixtures/screens';
import { mountPlayer } from '../test-support/mountPlayer';
import { stubApi } from '../test-support/stubApi';
import { JoinProvider } from '../slides/JoinContext';
import { guestView } from '../test-support/fixtures/guestStates';
import { presentationState } from '../test-support/fixtures/presenting';
import { deckPlay } from '../test-support/fixtures/screens';
import { stubDeckHub } from '../test-support/stubDeckHub';
import { Player } from './Player';

type Mount = Parameters<Parameters<typeof test>[2]>[0]['mount'];
type ClipboardWindow = { copiedLinks: string[] };

// Replaces the clipboard before the player mounts: every write is recorded, or
// refused when `refuse` is set, `delayMs` after the write was asked for.
async function stubClipboard(page: Page, refuse: boolean, delayMs = 0) {
  await page.evaluate(
    ([refused, delay]) => {
      const copied: string[] = [];
      (window as unknown as ClipboardWindow).copiedLinks = copied;
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: (text: string) =>
            new Promise<void>((resolve, reject) =>
              setTimeout(() => {
                if (refused) return reject(new Error('NotAllowedError'));
                copied.push(text);
                resolve();
              }, delay),
            ),
        },
      });
    },
    [refuse, delayMs] as const,
  );
}

function copiedLinks(page: Page) {
  return page.evaluate(() => (window as unknown as ClipboardWindow).copiedLinks);
}

// This page's full address with the given hash.
function linkWith(page: Page, hash: string) {
  const url = new URL(page.url());
  url.hash = hash;
  return url.href;
}

test.beforeEach(async ({ page }) => {
  await stubApi(page, {});
  await page.evaluate(() => window.history.replaceState(null, '', '#1'));
});

test('copy link button writes the current slide link with its hash', async ({ mount, page }) => {
  await stubClipboard(page, false);
  await page.evaluate(() => window.history.replaceState(null, '', '#3.2'));
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);

  await page.getByTestId('player-copy-link').click();

  await expect(page.getByTestId('player-copy-link-message')).toHaveText('Link copied');
  expect(await copiedLinks(page)).toEqual([linkWith(page, '#3.2')]);
});

test('copy link button writes the next slide link after moving on', async ({ mount, page }) => {
  await stubClipboard(page, false);
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);
  await page.getByTestId('player-copy-link').click();
  await page.getByTestId('player-next').click();
  await expect(page.getByTestId('player-count')).toHaveText(`2 / ${sampleDeck.slides.length}`);
  await expect(page.getByTestId('player-copy-link-message')).toBeHidden({ timeout: 500 });

  await page.getByTestId('player-copy-link').click();

  await expect.poll(() => copiedLinks(page)).toEqual([linkWith(page, '#1'), linkWith(page, '#2')]);
});

test('copy link button shows a message when the clipboard refuses', async ({ mount, page }) => {
  await stubClipboard(page, true);
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);

  await page.getByTestId('player-copy-link').click();

  await expect(page.getByTestId('player-copy-link-message')).toContainText("Couldn't copy");
  await expect(page.getByTestId('player-copy-link-message')).toHaveAttribute('role', 'alert');
});

test('copy link button is followed by fullscreen in Tab order', async ({ mount, page }) => {
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);

  await page.getByTestId('player-copy-link').focus();
  await page.keyboard.press('Tab');

  await expect(page.getByTestId('player-fullscreen')).toBeFocused();
});

test('copy link button shows a refusal that arrives after the message time', async ({
  mount,
  page,
}) => {
  await stubClipboard(page, true, 3200);
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);

  await page.getByTestId('player-copy-link').click();

  await expect(page.getByTestId('player-copy-link-message')).toBeHidden({ timeout: 500 });
  await expect(page.getByTestId('player-copy-link-message')).toContainText("Couldn't copy", {
    timeout: 4000,
  });
  await expect(page.getByTestId('player-copy-link-message')).toBeHidden({ timeout: 4000 });
});

test('copy link button still shows a refusal that arrives after moving on', async ({
  mount,
  page,
}) => {
  await stubClipboard(page, true, 1000);
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);

  await page.getByTestId('player-copy-link').click();
  await page.getByTestId('player-next').click();
  await expect(page.getByTestId('player-count')).toHaveText(`2 / ${sampleDeck.slides.length}`);

  await expect(page.getByTestId('player-copy-link-message')).toContainText("Couldn't copy", {
    timeout: 3000,
  });
});

test('copy link button keeps the newest answer when an older write settles later', async ({
  mount,
  page,
}) => {
  // The first write is refused after 1.5 s; the second one is copied at once.
  await page.evaluate(() => {
    let calls = 0;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: () =>
          new Promise<void>((resolve, reject) => {
            calls += 1;
            if (calls === 1) setTimeout(() => reject(new Error('NotAllowedError')), 1500);
            else resolve();
          }),
      },
    });
  });
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);

  await page.getByTestId('player-copy-link').click();
  await page.getByTestId('player-copy-link').click();
  await expect(page.getByTestId('player-copy-link-message')).toHaveText('Link copied');
  // Past the first write's refusal, still inside the second answer's 2.5 s.
  await page.waitForTimeout(1900);

  await expect(page.getByTestId('player-copy-link-message')).toHaveText('Link copied');
});

test('copy link button presses on Space instead of moving the slide', async ({ mount, page }) => {
  await stubClipboard(page, false);
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);

  await page.getByTestId('player-copy-link').focus();
  await page.keyboard.press('Space');

  await expect(page.getByTestId('player-copy-link-message')).toHaveText('Link copied');
  await expect(page.getByTestId('player-count')).toHaveText(`1 / ${sampleDeck.slides.length}`);
  expect(await copiedLinks(page)).toEqual([linkWith(page, '#1')]);
});

test('player Space on a focused control presses it and does not also advance', async ({
  mount,
  page,
}) => {
  await page.evaluate(() => window.history.replaceState(null, '', '#3'));
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);

  await page.getByTestId('player-previous').focus();
  await page.keyboard.press('Space');

  await expect(page.getByTestId('player-count')).toHaveText(`2 / ${sampleDeck.slides.length}`);
});

test('copy link button keeps focus when the keyboard moves the slide', async ({ mount, page }) => {
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);

  await page.getByTestId('player-copy-link').focus();
  await page.keyboard.press('ArrowRight');

  await expect(page.getByTestId('player-count')).toHaveText(`2 / ${sampleDeck.slides.length}`);
  await expect(page.getByTestId('player-copy-link')).toBeFocused();
});

async function expectBarInsideViewport(page: Page) {
  const viewport = page.viewportSize()!;
  const buttons = page.getByTestId('player-controls').locator('button');
  expect(await buttons.count()).toBeGreaterThanOrEqual(4);
  for (const button of await buttons.all()) {
    const box = await button.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
  }
}

test('player bar keeps every control inside a phone viewport', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await stubClipboard(page, true);
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);

  await expectBarInsideViewport(page);

  await page.getByTestId('player-copy-link').click();
  await expect(page.getByTestId('player-copy-link-message')).toBeVisible();
  const message = await page.getByTestId('player-copy-link-message').boundingBox();
  expect(message!.x).toBeGreaterThanOrEqual(0);
  expect(message!.x + message!.width).toBeLessThanOrEqual(360);
});

// The owner's player with its live chip, live or not, in the longest captions language.
async function mountOwner(page: Page, mount: Mount, live: boolean, slides = deckPlay.slides) {
  const join = { ...deckPlay.join, live };
  await page.route(`**/api/decks/${deckPlay.id}/live`, (request) =>
    request.fulfill({
      json: {
        sessionId: 'session-1',
        code: join.code,
        codeLabel: join.codeLabel,
        joinUrl: join.joinUrl,
        hostLabel: join.hostLabel,
        live,
        joinedCount: 128,
        joinBar: false,
        captions: true,
        screenCaptions: { language: 'zh-Hant', languages: ['zh-Hant', 'th'] },
        readingIn: null,
      },
    }),
  );
  await stubDeckHub(page, {
    presentation: {
      state: {
        ...presentationState({ deckId: deckPlay.id, slide: 1, step: 0, connected: [] }),
        seq: undefined,
      },
    },
    audience: { state: guestView('live').state },
  });
  await mount(
    <JoinProvider deckId={deckPlay.id} join={join} owner>
      <Player deck={{ ...deckPlay, slides, isOwner: true }} />
    </JoinProvider>,
  );
}

// Chinese (Traditional) has the longest name the big screen's caption list can hold here.
for (const width of [320, 360, 390]) {
  test(`player bar keeps every control inside a ${width} px phone viewport while live`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height: 640 });
    await mountOwner(page, mount, true);
    await expect(page.getByTestId('live-chip-end')).toBeVisible();
    await expect(page.getByTestId(CAPTIONS_TEST_IDS.liveChipLanguage)).toBeAttached();

    await expectBarInsideViewport(page);

    // The live controls share one row, and every button in the bar is 48 px high.
    const tops = new Set<number>();
    for (const control of [
      page.getByTestId('live-chip').getByRole('group'),
      page.getByTestId('live-chip-join-bar'),
      page.getByTestId(CAPTIONS_TEST_IDS.liveChipToggle),
      page.getByTestId(CAPTIONS_TEST_IDS.liveChipLanguage),
      page.getByTestId('live-chip-end'),
    ]) {
      const box = (await control.boundingBox())!;
      tops.add(Math.round(box.y));
      expect(box.height).toBe(48);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    expect(tops.size).toBe(1);
    for (const id of ['player-back', 'player-previous', 'player-next', 'player-copy-link']) {
      expect((await page.getByTestId(id).boundingBox())!.height).toBe(48);
    }
  });
}

// The bar's controls in view, by their middle, so controls of two heights on one row count as one.
async function barRows(page: Page) {
  const tops = new Set<number>();
  for (const id of ['player-back', 'player-next', 'player-copy-link', 'player-fullscreen']) {
    const box = (await page.getByTestId(id).boundingBox())!;
    tops.add(Math.round(box.y + box.height / 2));
  }
  return tops.size;
}

for (const width of [320, 360, 390, 430]) {
  test(`player bar keeps the owner's controls on one row at ${width} px when not live`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height: 640 });
    await mountOwner(page, mount, false);
    await expect(page.getByTestId('live-chip-go-live')).toBeVisible();

    await expectBarInsideViewport(page);
    expect(await barRows(page)).toBe(1);
    await expect(page.getByTestId('player-progress')).toBeAttached();
  });
}

for (const width of [320, 360, 390]) {
  for (const hash of ['#3', '#1']) {
    const dots = hash === '#3' ? 'with' : 'without';
    test(`player bar keeps a viewer ${dots} step dots on one row at ${width} px`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width, height: 640 });
      await page.evaluate((to) => window.history.replaceState(null, '', to), hash);
      await mountPlayer(mount, page, <Player deck={{ ...sampleDeck, sharedWithMe: true }} />);

      await expect(page.getByTestId('player-steps')).toBeVisible({ visible: hash === '#3' });
      await expectBarInsideViewport(page);
      expect(await barRows(page)).toBe(1);
    });
  }
}

for (const live of [true, false]) {
  test(`player bar buttons are 48 px on a phone held sideways, ${live ? 'live' : 'not live'}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await mountOwner(page, mount, live);
    await expect(page.getByTestId(live ? 'live-chip-end' : 'live-chip-go-live')).toBeVisible();

    await expectBarInsideViewport(page);
    for (const button of await page.getByTestId('player-controls').locator('button, a').all()) {
      expect((await button.boundingBox())!.height).toBe(48);
    }
  });
}

test('player bar keeps every control inside a phone viewport in fullscreen', async ({
  mount,
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await mountPlayer(mount, page, <Player deck={sampleDeck} />);

  await page.getByTestId('player-fullscreen').click();
  await expect(page.getByTestId('player-fullscreen')).toHaveAttribute(
    'aria-label',
    'Exit fullscreen',
  );

  await expectBarInsideViewport(page);
});

test('screenshot: player bar on a phone while live', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await mountOwner(page, mount, true);
  await expect(page.getByTestId('live-chip-end')).toBeVisible();
  await expect(page.getByTestId(CAPTIONS_TEST_IDS.liveChipLanguage)).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByTestId('player-controls')).toHaveScreenshot('player-bar-phone-live.png');
});

for (const bar of ['viewer', 'owner'] as const) {
  test(`player bar buttons are at least 8 px apart at 360 px, for the ${bar}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.evaluate(() => window.history.replaceState(null, '', '#3'));
    if (bar === 'owner') {
      await mountOwner(page, mount, false);
      await expect(page.getByTestId('live-chip-go-live')).toBeVisible();
    } else {
      // Without the Feedback button, which takes a row of its own on a phone (SW-2070).
      const deck = { ...sampleDeck, sharedWithMe: true, canComment: false };
      await mountPlayer(mount, page, <Player deck={deck} />);
    }
    await expect(page.getByTestId('player-fullscreen')).toBeVisible();

    const boxes = await page
      .getByTestId('player-controls')
      .locator('a, button')
      .evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect()).map((r) => ({ left: r.left, right: r.right })),
      );
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i].left - boxes[i - 1].right).toBeGreaterThanOrEqual(8);
    }
    const count = (await page.getByTestId('player-count').boundingBox())!;
    const line = (await page.getByTestId('player-progress').locator('..').boundingBox())!;
    expect(count.y - (line.y + line.height)).toBeGreaterThanOrEqual(8);
    expect(boxes[boxes.length - 1].right).toBeLessThanOrEqual(360);
    expect(await barRows(page)).toBe(1);
  });
}

test('player bar live controls are at least 8 px apart at 360 px', async ({ mount, page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await mountOwner(page, mount, true);

  const bar = (await page.getByTestId('live-chip-join-bar').boundingBox())!;
  const captions = (await page.getByTestId(CAPTIONS_TEST_IDS.liveChipToggle).boundingBox())!;

  expect(captions.x - (bar.x + bar.width)).toBeGreaterThanOrEqual(8);
});

for (const width of [320, 360]) {
  for (const who of ['owner', 'viewer'] as const) {
    test(`PlayerControls_WithAThreeDigitCountFor${who === 'owner' ? 'TheOwner' : 'AViewer'}At${width}_ShouldKeepTheCountOnOneLine`, async ({
      mount,
      page,
    }) => {
      await page.setViewportSize({ width, height: 640 });
      await page.evaluate(() => window.history.replaceState(null, '', '#118'));
      const slides = Array.from(
        { length: 120 },
        (_, index) => deckPlay.slides[index % deckPlay.slides.length],
      );
      if (who === 'owner') {
        await mountOwner(page, mount, false, slides);
        await expect(page.getByTestId('live-chip-go-live')).toBeVisible();
      } else {
        await mountPlayer(
          mount,
          page,
          <Player deck={{ ...sampleDeck, slides, sharedWithMe: true }} />,
        );
      }
      const count = page.getByTestId('player-count');
      await expect(count).toHaveText('118 / 120');
      await page.evaluate(() => document.fonts.ready);

      const lines = await count.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
      });
      expect(lines).toBe(1);
      await expectBarInsideViewport(page);
      expect(await barRows(page)).toBe(1);
    });
  }
}
