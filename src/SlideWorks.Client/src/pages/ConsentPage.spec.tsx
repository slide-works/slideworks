import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../AppRoutes';
import { consent, me } from '../test-support/fixtures/screens';
import { stubApi } from '../test-support/stubApi';

const REQUEST = 'req_123';
const CONSENT_PATH = `/api/oauth/consent/${REQUEST}`;

test('consent page shows client name and both buttons', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: me }, [CONSENT_PATH]: { json: consent } });
  await mount(<AppRoutes />, { hooksConfig: { route: `/oauth/consent?request=${REQUEST}` } });
  await expect(page.getByTestId('consent-client-name')).toHaveText('Claude');
  await expect(page.getByTestId('consent-scope')).toContainText('decks');
  await expect(page.getByTestId('consent-allow')).toHaveText('Allow');
  await expect(page.getByTestId('consent-deny')).toHaveText('Deny');
  await expect(page.getByTestId('consent-returns-to-host')).toHaveText('127.0.0.1:33418');
  await expect(page.getByTestId('consent-gone')).toHaveCount(0);
});

test('consent page names an app scheme the answer goes back to', async ({ mount, page }) => {
  const cursor = { ...consent, clientName: 'Cursor', returnsTo: 'cursor://anysphere.cursor-mcp' };
  await stubApi(page, { '/api/me': { json: me }, [CONSENT_PATH]: { json: cursor } });
  await mount(<AppRoutes />, { hooksConfig: { route: `/oauth/consent?request=${REQUEST}` } });
  await expect(page.getByTestId('consent-client-name')).toHaveText('Cursor');
  await expect(page.getByTestId('consent-returns-to')).toContainText(
    'Your answer goes back to cursor://anysphere.cursor-mcp.',
  );
});

test('expired request shows message', async ({ mount, page }) => {
  await stubApi(page, {
    '/api/me': { json: me },
    [CONSENT_PATH]: {
      status: 410,
      json: { error: 'This request has expired or was already answered.' },
    },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: `/oauth/consent?request=${REQUEST}` } });
  await expect(page.getByTestId('consent-gone')).toContainText(
    'This request has expired or was already answered',
  );
  await expect(page.getByRole('heading', { name: 'Request no longer open' })).toBeVisible();
  await expect(page.getByTestId('consent-allow')).toHaveCount(0);
});

test('allow posts approve and follows the redirect', async ({ mount, page }) => {
  const redirect = 'http://127.0.0.1:33418/callback?code=abc&state=xyz';
  let posted: unknown = null;
  await stubApi(page, { '/api/me': { json: me } });
  await page.route(`**${CONSENT_PATH}`, (route) => {
    if (route.request().method() === 'POST') {
      posted = route.request().postDataJSON();
      return route.fulfill({ json: { redirect } });
    }
    return route.fulfill({ json: consent });
  });
  await page.route('http://127.0.0.1:33418/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p data-testid="agent-callback">done</p>' }),
  );
  await mount(<AppRoutes />, { hooksConfig: { route: `/oauth/consent?request=${REQUEST}` } });
  await page.getByTestId('consent-allow').click();
  await expect(page).toHaveURL(redirect);
  expect(posted).toEqual({ approve: true });
});

test('no request id shows message', async ({ mount, page }) => {
  await stubApi(page, { '/api/me': { json: me } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/oauth/consent' } });
  await expect(page.getByTestId('consent-gone')).toBeVisible();
});

for (const width of [320, 1280]) {
  test(`a long app name stays inside the card at ${width} px`, async ({ mount, page }) => {
    const long = { ...consent, clientName: 'Extraordinarilylongagentname'.repeat(4) };
    await page.setViewportSize({ width, height: 740 });
    await stubApi(page, { '/api/me': { json: me }, [CONSENT_PATH]: { json: long } });
    await mount(<AppRoutes />, { hooksConfig: { route: `/oauth/consent?request=${REQUEST}` } });
    const card = page.getByTestId('auth-card');

    await expect(card.locator('img')).toBeVisible();
    await expect(card).toContainText('SlideWorks');
    expect(await card.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    // Allow stays first, then Deny.
    const allow = (await page.getByTestId('consent-allow').boundingBox())!;
    const deny = (await page.getByTestId('consent-deny').boundingBox())!;
    expect(allow.x + allow.width).toBeLessThan(deny.x);
  });
}

test('the app name stands apart from our words and cannot paint outside its box', async ({
  mount,
  page,
}) => {
  const tricky = { ...consent, clientName: '\u202eClaude' };
  await stubApi(page, { '/api/me': { json: me }, [CONSENT_PATH]: { json: tricky } });
  await mount(<AppRoutes />, { hooksConfig: { route: `/oauth/consent?request=${REQUEST}` } });
  const name = page.getByTestId('consent-client-name');

  expect(await name.evaluate((el) => el.tagName)).toBe('BDI');
  await expect(name).toHaveCSS('display', 'block');
  await expect(name).toHaveCSS('overflow', 'hidden');
  await expect(page.getByTestId('consent-title')).toHaveCSS('overflow', 'hidden');
});

test('screenshot: consent page', async ({ mount, page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await stubApi(page, {
    '/api/me': { json: { ...me, avatar: { ...me.avatar, pictureUrl: null } } },
    [CONSENT_PATH]: { json: consent },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: `/oauth/consent?request=${REQUEST}` } });
  await expect(page.getByTestId('consent-allow')).toBeVisible();
  await expect(page.getByTestId('auth-card').locator('img')).toHaveJSProperty('complete', true);
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot('consent-page.png');
});
