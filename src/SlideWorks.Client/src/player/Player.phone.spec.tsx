import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { GUEST_TEST_IDS } from '../guest/testIds';
import { LocationProbe } from '../test-support/LocationProbe';
import { sampleDeck } from '../test-support/fixtures/screens';
import { mountPlayer } from '../test-support/mountPlayer';
import { expectTouchSize, PHONE, SIDEWAYS, SMALL_PHONE } from '../test-support/phone';
import { stubApi } from '../test-support/stubApi';
import { TABLET_SIZES } from '../test-support/tabletSizes';
import { Player } from './Player';
import type { AudienceControl } from './Player';

const ownerDeck = { ...sampleDeck, isOwner: true };

const hint = (page: Page) => page.getByTestId(GUEST_TEST_IDS.portraitHint);
const close = (page: Page) => page.getByTestId(GUEST_TEST_IDS.portraitHintClose);
const count = (page: Page) => page.getByTestId('player-count');
const stored = (page: Page) => page.evaluate(() => window.localStorage.getItem('sw.landscapeHint'));

// The media query reports a turn on the next frame.
const nextFrame = (page: Page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(true))));

// The slide is in the middle of everything above the bar, hint or no hint.
async function expectSlideInTheMiddle(page: Page) {
  const player = (await page.getByTestId('player').boundingBox())!;
  const bar = (await page.getByTestId('player-controls').boundingBox())!;
  const slide = (await page.getByTestId('player-canvas').boundingBox())!;
  expect(slide.y + slide.height / 2).toBeCloseTo((player.y + bar.y) / 2, 0);
}

test.beforeEach(async ({ page }) => {
  await stubApi(page, {});
  await page.evaluate(() => window.history.replaceState(null, '', '#1'));
});

test.describe('on a phone', () => {
  test.use(PHONE);

  test('Player_WhenAPhoneIsHeldUpright_ShouldSayToTurnIt', async ({ mount, page }) => {
    await mountPlayer(mount, page, <Player deck={sampleDeck} />);

    await expect(hint(page)).toBeInViewport({ ratio: 1 });
    await expect(hint(page)).toContainText('Turn sideways to read the slide full screen');
    const words = (await hint(page).boundingBox())!;
    const slide = (await page.getByTestId('player-canvas').boundingBox())!;
    expect(words.y + words.height).toBeLessThanOrEqual(slide.y);
    await expectSlideInTheMiddle(page);

    // The keys and a tap on the slide's right side still move it.
    await page.keyboard.press('ArrowRight');
    await expect(count(page)).toHaveText(`2 / ${sampleDeck.slides.length}`);
    await page.touchscreen.tap(slide.x + slide.width * 0.9, slide.y + slide.height / 2);
    await expect(count(page)).toHaveText(`3 / ${sampleDeck.slides.length}`);

    await page.emulateMedia({ media: 'print' });
    await expect(hint(page)).toBeHidden();
  });

  test('Player_WhenTheHintIsClosed_ShouldNotShowItAgain', async ({ mount, page }) => {
    const player = await mountPlayer(mount, page, <Player deck={sampleDeck} />);

    await close(page).tap();

    await expect(hint(page)).toHaveCount(0);
    await expect(page.getByTestId('player-next')).toBeFocused();
    await expect(count(page)).toHaveText(`1 / ${sampleDeck.slides.length}`);
    await expectSlideInTheMiddle(page);
    expect(await stored(page)).not.toBeNull();

    await player.unmount();
    await mountPlayer(mount, page, <Player deck={sampleDeck} />);
    await expect(hint(page)).toHaveCount(0);
  });

  test('Player_WhenTheHintWasClosedOnTheGuestPage_ShouldNotShowIt', async ({ mount, page }) => {
    await page.evaluate(() => window.localStorage.setItem('sw.landscapeHint', '1'));
    await mountPlayer(mount, page, <Player deck={sampleDeck} />);

    await expect(hint(page)).toHaveCount(0);
  });

  test('Player_WhenThePhoneIsTurned_ShouldDropTheHint', async ({ mount, page }) => {
    await mountPlayer(mount, page, <Player deck={sampleDeck} />);
    await expect(hint(page)).toBeVisible();

    await page.setViewportSize(SIDEWAYS.viewport);
    await expect(hint(page)).toBeHidden();
    await nextFrame(page);
    await page.setViewportSize(PHONE.viewport);

    await expect(hint(page)).toHaveCount(0);
    expect(await stored(page)).not.toBeNull();
  });

  test('Player_InFullscreenOrBlackedOut_ShouldHideTheHintAndKeepIt', async ({ mount, page }) => {
    const audience: AudienceControl = {
      position: null,
      live: true,
      driven: false,
      black: true,
      skipDeepDives: false,
      send: () => {},
    };
    const blackedOut = await mountPlayer(
      mount,
      page,
      <Player deck={sampleDeck} audience={audience} />,
    );
    await expect(page.getByTestId('blackout')).toBeVisible();
    await expect(hint(page)).toHaveCount(0);
    await blackedOut.unmount();

    await mountPlayer(mount, page, <Player deck={sampleDeck} />);
    await page.getByTestId('player-fullscreen').tap();
    await expect(page.getByTestId('player-fullscreen')).toHaveAccessibleName('Exit fullscreen');
    await expect(hint(page)).toBeHidden();

    await page.getByTestId('player-fullscreen').tap();
    await expect(hint(page)).toBeVisible();
    expect(await stored(page)).toBeNull();
  });

  test('Player_WhenPIsPressedOnAPhone_ShouldOpenNoAudienceWindow', async ({ mount, page }) => {
    await page.evaluate(() => {
      window.open = (url) => {
        document.body.dataset.opened = String(url);
        return null;
      };
    });
    await mountPlayer(
      mount,
      page,
      <LocationProbe>
        <Player deck={ownerDeck} />
      </LocationProbe>,
    );

    await page.keyboard.press('p');

    await expect(page.getByTestId('location')).toHaveText(`/decks/${ownerDeck.id}/present`);
    await expect(page.locator('body')).not.toHaveAttribute('data-opened');
  });
});

test.describe('on a tablet', () => {
  test.use({ hasTouch: true, viewport: TABLET_SIZES.ipad11Sideways });

  test('BlackScreen_WhenOnTouch_ShouldOfferAButtonAndNameNoKey', async ({ mount, page }) => {
    const sent: unknown[] = [];
    const audience: AudienceControl = {
      position: { slide: 2, step: 0 },
      live: true,
      driven: false,
      black: true,
      skipDeepDives: false,
      send: (update) => {
        sent.push(update);
      },
    };
    await mountPlayer(mount, page, <Player deck={sampleDeck} audience={audience} />);
    const words = page.getByTestId('blackout-hint');
    const button = words.getByRole('button', { name: 'Bring the slide back' });
    await expect(words).toHaveText('Black screen Bring the slide back');
    await expect(count(page)).toHaveText(`2 / ${sampleDeck.slides.length}`);
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await button.tap();

    const back = { slide: 2, step: 0, black: false, skipDeepDives: false };
    await expect.poll(() => sent).toEqual([back]);
    await expect(count(page)).toHaveText(`2 / ${sampleDeck.slides.length}`);
    await page.keyboard.press('b');
    await expect.poll(() => sent).toEqual([back, back]);
  });

  test('Player_WhenPIsPressedOnATablet_ShouldOpenNoAudienceWindow', async ({ mount, page }) => {
    await page.evaluate(() => {
      window.open = (url) => {
        document.body.dataset.opened = String(url);
        return null;
      };
    });
    await mountPlayer(
      mount,
      page,
      <LocationProbe>
        <Player deck={ownerDeck} />
      </LocationProbe>,
    );

    await page.keyboard.press('p');

    await expect(page.getByTestId('location')).toHaveText(`/decks/${ownerDeck.id}/present`);
    await expect(page.locator('body')).not.toHaveAttribute('data-opened');
  });
});

test.describe('on the narrowest phone', () => {
  test.use(SMALL_PHONE);

  test('Player_WhenTheNarrowestPhoneIsUpright_ShouldKeepTheHintClearOfTheSlide', async ({
    mount,
    page,
  }) => {
    await mountPlayer(mount, page, <Player deck={ownerDeck} />);

    await expect(hint(page)).toBeInViewport({ ratio: 1 });
    const words = (await hint(page).boundingBox())!;
    const slide = (await page.getByTestId('player-canvas').boundingBox())!;
    expect(words.y + words.height).toBeLessThanOrEqual(slide.y);
    await expectSlideInTheMiddle(page);
  });

  // At 200% text the hint lies over the slide, so it must hide what is under it.
  test('Player_WhenTheHintLiesOverTheSlide_ShouldHaveASolidGround', async ({ mount, page }) => {
    await mountPlayer(mount, page, <Player deck={ownerDeck} />);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });

    await expectTouchSize(close(page));
    const ground = await hint(page).evaluate(
      (el) => getComputedStyle(el.parentElement!).backgroundColor,
    );
    // Opaque: rgb or oklab with no alpha under 1.
    expect(ground).toMatch(/^(rgb\([^,]+,[^,]+,[^,]+\)|oklab\([^/]+\)|oklch\([^/]+\))$/);
    const words = (await hint(page).boundingBox())!;
    const under = (await hint(page).locator('..').boundingBox())!;
    expect(under).toEqual(words);
  });
});

test.describe('in the audience window or on a computer', () => {
  test.use(PHONE);

  // ?present without a presentation to follow: the same player, in the room's window.
  test('Player_InTheAudienceWindowOrOnAComputer_ShouldShowNoHint', async ({ mount, page }) => {
    await mount(<Player deck={sampleDeck} />, { hooksConfig: { route: '/?present' } });

    await expect(page.getByTestId('player-canvas')).toBeVisible();
    await expect(hint(page)).toHaveCount(0);
    expect(await stored(page)).toBeNull();
  });
});

test.describe('on a computer', () => {
  test.use({ viewport: PHONE.viewport });

  test('Player_InAnUprightWindowOnAComputer_ShouldShowNoHint', async ({ mount, page }) => {
    await mountPlayer(mount, page, <Player deck={sampleDeck} />);

    await expect(hint(page)).toHaveCount(0);
    await page.setViewportSize(SIDEWAYS.viewport);
    await nextFrame(page);
    expect(await stored(page)).toBeNull();
  });
});
