import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import type { DeckPrintView, LooksView } from '../../api/types';
import { AppRoutes } from '../../AppRoutes';
import { Player } from '../../player/Player';
import {
  PALETTES,
  TEMPLATES,
  looksPaletteOf,
  looksTemplateOf,
} from '../../test-support/fixtures/lookViewOf';
import { deckPrint, me } from '../../test-support/fixtures/screens';
import { deckCorrectionsView } from '../../test-support/fixtures/deckCorrections';
import { mountPlayer } from '../../test-support/mountPlayer';
import { stubApi } from '../../test-support/stubApi';
import { CODE_SLIDE_NUMBER, pageDeckWithCode, playDeckWithCode } from './CodeLayoutPlaces.samples';

// A code slide with two focus ranges and a callout on the last step, in the places a slide is drawn elsewhere than on
// its own: the player, a deck page's thumbnail and print.
test.use({ viewport: { width: 1920, height: 1080 } });

const slide = (page: Page) => page.getByTestId(`slide-${CODE_SLIDE_NUMBER}`);
const litLines = (page: Page) =>
  page
    .locator('[data-lit]')
    .evaluateAll((lines) => lines.map((line) => Number(line.getAttribute('data-line'))));

test.beforeEach(async ({ page }) => {
  await page.route(`**/api/images/img_logo0001`, (route) =>
    route.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
});

test('the player lights one focus per step and shows the callout on the last', async ({
  mount,
  page,
}) => {
  await stubApi(page, {});
  await page.evaluate(
    (hash) => window.history.replaceState(null, '', hash),
    `#${CODE_SLIDE_NUMBER}.1`,
  );
  await mountPlayer(mount, page, <Player deck={playDeckWithCode()} />);
  await expect(slide(page).getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  expect(await litLines(page)).toEqual([3, 4]);
  await expect(slide(page).getByTestId('code-focus')).toHaveText('Lines 3 to 4');
  await page.keyboard.press('ArrowRight');
  expect(await litLines(page)).toEqual([3, 4, 6, 7]);
  await expect(slide(page).locator('[data-revealed="true"]')).toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(slide(page).getByTestId('body-callout').locator('[data-revealed]')).toHaveAttribute(
    'data-revealed',
    'true',
  );
  expect(await litLines(page)).toEqual([3, 4, 6, 7]);
});

test('a deck thumbnail draws the code at its last step: every focus lit and the callout', async ({
  mount,
  page,
}) => {
  const view = pageDeckWithCode();
  const looks: LooksView = {
    templates: TEMPLATES.map(looksTemplateOf),
    palettes: PALETTES.map(looksPaletteOf),
  };
  await page.route('**/api/looks', (route) => route.fulfill({ json: looks }));
  await page.route(`**/api/decks/${view.id}/corrections`, (route) =>
    route.fulfill({ json: deckCorrectionsView() }),
  );
  await page.route(`**${view.look.logo!.url}`, (route) =>
    route.fulfill({ path: 'src/test-support/fixtures/sample-image.png', contentType: 'image/png' }),
  );
  await stubApi(page, { '/api/me': { json: me }, [`/api/decks/${view.id}`]: { json: view } });
  await mount(<AppRoutes />, { hooksConfig: { route: `/decks/${view.id}` } });

  const thumb = page.getByTestId('deck-thumb').nth(CODE_SLIDE_NUMBER - 1);
  await expect(thumb.getByTestId(`slide-${CODE_SLIDE_NUMBER}`)).toHaveAttribute(
    'data-layout',
    'code',
  );
  await expect(thumb.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  expect(await litLines(page)).toEqual([3, 4, 6, 7]);
  await expect(thumb.getByTestId('body-callout')).toContainText('Both reads are cached.');
});

test('print draws the code at its last step: every focus lit and the callout', async ({
  mount,
  page,
}) => {
  const view: DeckPrintView = { ...deckPrint, deck: playDeckWithCode() };
  await stubApi(page, {
    [`/api/render/${view.deck.id}/session`]: { json: {} },
    [`/api/render/${view.deck.id}/print`]: { json: view },
  });
  await mount(<AppRoutes />, {
    hooksConfig: { route: `/print/${view.deck.id}#token=print-token` },
  });

  await expect(page.getByTestId('print-deck')).toHaveAttribute('data-ready', 'true');
  const printed = page.getByTestId('print-slide').nth(CODE_SLIDE_NUMBER - 1);
  await expect(printed.getByTestId('code-window')).toHaveAttribute('data-drawing', 'done');
  expect(await litLines(page)).toEqual([3, 4, 6, 7]);
  await expect(printed.getByTestId('body-callout').locator('[data-revealed]')).toHaveAttribute(
    'data-revealed',
    'true',
  );
});
