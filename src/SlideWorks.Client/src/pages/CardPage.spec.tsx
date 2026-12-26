import { test, expect } from '@playwright/experimental-ct-react';
import type { Page, Request } from 'playwright/test';
import type { CardView } from '../api/types';
import { AppRoutes } from '../AppRoutes';
import { card as sampleCard } from '../test-support/fixtures/screens';
import { SAMPLE_IMAGE_ID } from '../test-support/fixtures/layoutSlots';
import { stubApi } from '../test-support/stubApi';

const DECK = 'deck123';
const TOKEN = 'card-token';
const cardPath = `/api/render/${DECK}/card`;
// The card sample is a built-in deck's, with no title art. The page draws the look's art, so the cards mounted here
// name the waves themselves.
const card: CardView = {
  ...sampleCard,
  look: { ...sampleCard.look, art: { kind: 'generator', generator: 'waves', url: null } },
};
const linkCard: CardView = {
  ...card,
  look: { ...card.look, logo: null },
};
const withLogo: CardView = {
  ...card,
  look: { ...card.look, logo: { url: `/api/images/${SAMPLE_IMAGE_ID}` } },
};

// Every /api request and hub connection the page makes, so a test can prove
// none goes out without the render token (no signed-in fetch slips in).
function recordRequests(page: Page) {
  const requests: Request[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/') || path.startsWith('/hubs/')) requests.push(request);
  });
  page.on('websocket', (socket) => {
    throw new Error(`unexpected socket ${socket.url()}`);
  });
  return requests;
}

async function stubCard(page: Page, view: CardView) {
  await stubApi(page, { [cardPath]: { json: view } });
}

test('card page for a link deck shows its kicker, title, subtitle, byline, swatch and host', async ({
  mount,
  page,
}) => {
  await stubCard(page, linkCard);
  const requests = recordRequests(page);
  await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}#token=${TOKEN}` } });

  const shareCard = page.getByTestId('share-card');
  await expect(shareCard).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('share-card-title')).toHaveText(card.title!);
  await expect(page.getByTestId('share-card-subtitle')).toHaveText(card.subtitle!);
  await expect(page.getByTestId('share-card-byline')).toHaveText(
    `${card.slideCount} slides · ${card.author}`,
  );
  await expect(page.getByTestId('share-card-swatch')).toBeVisible();
  // Mockups section 09: the deck's own kicker at the top and the site's host at the bottom right.
  await expect(page.getByTestId('share-card-kicker')).toHaveText(card.kicker!);
  await expect(page.getByTestId('share-card-host')).toHaveText(card.host);
  await expect(shareCard).not.toContainText(card.look.palette.label);
  await expect(shareCard).toHaveAttribute('data-generic', 'false');
  await expect(shareCard).not.toHaveAttribute('data-error');

  expect(
    requests.map((request) => `${request.method()} ${new URL(request.url()).pathname}`),
  ).toEqual([`GET ${cardPath}`]);
  expect(await requests[0].allHeaders()).toMatchObject({ 'x-render-token': TOKEN });
  expect((await requests[0].allHeaders()).cookie).toBeUndefined();
});

test('card page for a deck with no kicker shows no kicker line', async ({ mount, page }) => {
  await stubCard(page, { ...linkCard, kicker: null });
  await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}#token=${TOKEN}` } });

  await expect(page.getByTestId('share-card')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('share-card-title')).toHaveText(card.title!);
  await expect(page.getByTestId('share-card-kicker')).toHaveCount(0);
  await expect(page.getByTestId('share-card-host')).toHaveText(card.host);
});

test('card page waits for the logo before it is ready', async ({ mount, page }) => {
  await stubCard(page, withLogo);
  const requests = recordRequests(page);
  await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}#token=${TOKEN}` } });

  await expect(page.getByTestId('share-card')).toHaveAttribute('data-ready', 'true');
  await expect(page.getByTestId('share-card-swatch')).toHaveCount(0);
  // Every request, the logo's included, carries the token in the header.
  expect(requests.map((request) => new URL(request.url()).pathname)).toEqual([
    cardPath,
    `/api/images/${SAMPLE_IMAGE_ID}`,
  ]);
  for (const request of requests) {
    expect(await request.allHeaders()).toMatchObject({ 'x-render-token': TOKEN });
  }
});

test('card page sends the token header and no cookie on every /api request', async ({
  mount,
  page,
}) => {
  // A cookie the page could send: credentials 'omit' must keep it off every request.
  await page
    .context()
    .addCookies([
      { name: 'sw_session', value: 'signed-in', url: page.url() || 'http://localhost' },
    ]);
  await stubCard(page, withLogo);
  const requests = recordRequests(page);
  await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}#token=${TOKEN}` } });

  await expect(page.getByTestId('share-card')).toHaveAttribute('data-ready', 'true');
  expect(requests).toHaveLength(2);
  for (const request of requests) {
    // allHeaders(), because headers() hides the Cookie header.
    const headers = await request.allHeaders();
    expect(headers['x-render-token']).toBe(TOKEN);
    expect(headers.cookie).toBeUndefined();
  }
});

test('card page removes the token from the address bar', async ({ mount, page }) => {
  await stubCard(page, linkCard);
  await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}#token=${TOKEN}` } });

  await expect(page.getByTestId('share-card')).toHaveAttribute('data-ready', 'true');
  expect(await page.evaluate(() => window.location.href)).not.toContain(TOKEN);
});

test('card page for a logo that fails to load sets data-error', async ({ mount, page }) => {
  await stubCard(page, { ...card, look: { ...card.look, logo: { url: '/api/images/missing' } } });
  await page.route('**/api/images/missing', (route) => route.fulfill({ status: 404 }));
  await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}#token=${TOKEN}` } });

  const shareCard = page.getByTestId('share-card');
  // The engine adds 'Rendering failed: ', giving L9's 'Rendering failed: image <id>'.
  await expect(shareCard).toHaveAttribute('data-error', 'image missing');
  await expect(shareCard).not.toHaveAttribute('data-ready');
});

test('card page without a token sets data-error and makes no request', async ({ mount, page }) => {
  const requests = recordRequests(page);
  await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}` } });

  const shareCard = page.getByTestId('share-card');
  await expect(shareCard).toHaveAttribute('data-error', 'Render token missing');
  await expect(shareCard).not.toHaveAttribute('data-ready');
  expect(requests).toEqual([]);
});

test('card page shows the server error when the card is not found', async ({ mount, page }) => {
  await stubApi(page, { [cardPath]: { status: 404, json: { error: 'Deck not found' } } });
  await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}#token=${TOKEN}` } });

  const shareCard = page.getByTestId('share-card');
  await expect(shareCard).toHaveAttribute('data-error', 'Card request failed: Deck not found');
  await expect(page.getByTestId('share-card-title')).toHaveCount(0);
});

test('card page for a deck the server makes generic names nothing about it', async ({
  mount,
  page,
}) => {
  await stubCard(page, {
    ...card,
    generic: true,
    kicker: null,
    title: null,
    subtitle: null,
    author: null,
    slideCount: 0,
  });
  await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}#token=${TOKEN}` } });

  const shareCard = page.getByTestId('share-card');
  await expect(shareCard).toHaveAttribute('data-ready', 'true');
  await expect(shareCard).toHaveAttribute('data-generic', 'true');
  await expectPrivateCard(page, card.host);
  await expect(shareCard).not.toContainText(card.title ?? '');
});

// The mockups' private card (section 09, SW-169 D2): no title, subtitle or author of any deck.
async function expectPrivateCard(page: Page, host: string) {
  await expect(page.getByTestId('share-card-kicker')).toHaveText('Private deck');
  await expect(page.getByTestId('share-card-title')).toHaveText('SlideWorks');
  await expect(page.getByTestId('share-card-subtitle')).toHaveText('Sign in to view this deck.');
  await expect(page.getByTestId('share-card-byline')).toHaveText('');
  await expect(page.getByTestId('share-card-swatch')).toBeVisible();
  await expect(page.getByTestId('share-card-host')).toHaveText(host);
}

test('generic card is the private card with the host it is given, and makes no request', async ({
  mount,
  page,
}) => {
  const requests = recordRequests(page);
  await mount(<AppRoutes />, {
    hooksConfig: { route: '/card/generic?host=slideworks.example' },
  });

  const shareCard = page.getByTestId('share-card');
  await expect(shareCard).toHaveAttribute('data-ready', 'true');
  await expect(shareCard).toHaveAttribute('data-generic', 'true');
  await expectPrivateCard(page, 'slideworks.example');
  expect(requests).toEqual([]);
});

test('generic card with no host shows none', async ({ mount, page }) => {
  await mount(<AppRoutes />, { hooksConfig: { route: '/card/generic' } });

  await expect(page.getByTestId('share-card')).toHaveAttribute('data-ready', 'true');
  await expectPrivateCard(page, '');
});

test("card page draws the look's waves in accent-2", async ({ mount, page }) => {
  await stubCard(page, linkCard);
  await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}#token=${TOKEN}` } });

  const shareCard = page.getByTestId('share-card');
  await expect(shareCard).toHaveAttribute('data-ready', 'true');
  const waves = shareCard.locator('svg path').first();
  await expect(waves).toBeVisible();
  const [stroke, accent] = await Promise.all([
    waves.evaluate((el) => getComputedStyle(el).stroke),
    shareCard.evaluate((el) => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--sw-accent-2)';
      el.appendChild(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    }),
  ]);
  expect(stroke).toBe(accent);
});

test('card page draws an uploaded art image', async ({ mount, page }) => {
  const url = '/api/templates/tpl_t/assets/art';
  await page.route(`**${url}`, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
        'base64',
      ),
    }),
  );
  await stubCard(page, {
    ...linkCard,
    look: { ...linkCard.look, art: { kind: 'image', generator: null, url } },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}#token=${TOKEN}` } });

  const shareCard = page.getByTestId('share-card');
  await expect(shareCard).toHaveAttribute('data-ready', 'true');
  await expect(shareCard.locator(`img[src='${url}']`)).toHaveCount(1);
  await expect(shareCard.locator('svg')).toHaveCount(0);
});

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const artCard = (url: string): CardView => ({
  ...linkCard,
  look: { ...linkCard.look, art: { kind: 'image', generator: null, url } },
});

test('card page is not ready until its art image has loaded', async ({ mount, page }) => {
  const url = '/api/templates/tpl_t/assets/art';
  let release: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**${url}`, async (route) => {
    await held;
    await route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL });
  });
  await stubCard(page, artCard(url));
  await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}#token=${TOKEN}` } });

  const shareCard = page.getByTestId('share-card');
  await expect(shareCard.getByTestId('share-card-title')).toBeVisible();
  // Fonts settle well within this; the held image is the only thing left to wait for.
  await page.waitForTimeout(500);
  await expect(shareCard).not.toHaveAttribute('data-ready');
  release();
  await expect(shareCard).toHaveAttribute('data-ready', 'true');
});

test('card page hides a broken art image and is still ready', async ({ mount, page }) => {
  const url = '/api/templates/tpl_t/assets/missing';
  await page.route(`**${url}`, (route) => route.fulfill({ status: 404 }));
  await stubCard(page, artCard(url));
  await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}#token=${TOKEN}` } });

  const shareCard = page.getByTestId('share-card');
  await expect(shareCard).toHaveAttribute('data-ready', 'true');
  await expect(shareCard).not.toHaveAttribute('data-error');
  await expect(shareCard.locator('img')).toHaveCount(0);
});

test('card page draws no art from a url outside the template assets', async ({ mount, page }) => {
  await stubCard(page, artCard('https://example.com/art.png'));
  await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}#token=${TOKEN}` } });

  const shareCard = page.getByTestId('share-card');
  await expect(shareCard).toHaveAttribute('data-ready', 'true');
  await expect(shareCard.locator('img')).toHaveCount(0);
  await expect(shareCard.locator('svg')).toHaveCount(0);
});

test('card page draws no art when the look has none', async ({ mount, page }) => {
  await stubCard(page, {
    ...linkCard,
    look: { ...linkCard.look, art: { kind: 'none', generator: null, url: null } },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}#token=${TOKEN}` } });

  const shareCard = page.getByTestId('share-card');
  await expect(shareCard).toHaveAttribute('data-ready', 'true');
  await expect(shareCard.locator('svg')).toHaveCount(0);
  await expect(shareCard.locator('img')).toHaveCount(0);
});

// Baselines come from CI's playwright job (ct-new-baselines), never this host.
test('link deck card screenshot', async ({ mount, page }) => {
  await stubCard(page, linkCard);
  await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}#token=${TOKEN}` } });

  const shareCard = page.getByTestId('share-card');
  await expect(shareCard).toHaveAttribute('data-ready', 'true');
  await expect(shareCard).toHaveScreenshot('card-link-deck.png');
});

test('generic card screenshot', async ({ mount, page }) => {
  await mount(<AppRoutes />, {
    hooksConfig: { route: '/card/generic?host=slideworks.example' },
  });

  const shareCard = page.getByTestId('share-card');
  await expect(shareCard).toHaveAttribute('data-ready', 'true');
  await expect(shareCard).toHaveScreenshot('card-generic.png');
});

// SW-1827: the title's box clips its third line, so it must be tall enough for every glyph on the lines it keeps.
// Each title fits in two lines.
// Whatever overflow hidden would cut off shows up as a difference once it is lifted.
for (const [name, title] of [
  ['one line with descenders', 'Ship, typography, joy'],
  ['two lines with descenders', 'Typography jumps quickly by the judging gypsy gqjp'],
  ['Thai marks above and below', 'ผู้ที่ปฏิญญูกตัญญูรู้ที่นี่ฟื้นฟูปู่ย่าตุ้ยนุ้ยกุ้งปิ้ง'],
  ['Japanese', '小さく出荷して早く学ぶための習慣'],
]) {
  test(`card title is not clipped: ${name}`, async ({ mount, page }) => {
    await stubCard(page, { ...linkCard, title });
    await mount(<AppRoutes />, { hooksConfig: { route: `/card/${DECK}#token=${TOKEN}` } });
    await expect(page.getByTestId('share-card')).toHaveAttribute('data-ready', 'true');

    const heading = page.getByTestId('share-card-title');
    const box = (await heading.boundingBox())!;
    const clip = { x: box.x, y: box.y - 30, width: box.width, height: box.height + 60 };
    // Only the title's ink: its neighbours would differ for no reason if they overlapped the margin.
    await heading.evaluate((el) => {
      for (const other of el.parentElement!.children)
        if (other !== el) (other as HTMLElement).style.visibility = 'hidden';
    });
    const clipped = await page.screenshot({ clip });
    await heading.evaluate((el) => (el.style.overflow = 'visible'));
    expect((await page.screenshot({ clip })).equals(clipped)).toBe(true);
  });
}
