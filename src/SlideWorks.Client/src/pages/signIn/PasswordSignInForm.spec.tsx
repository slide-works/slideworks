import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../../AppRoutes';
import { PHONE, expectTouchSize } from '../../test-support/phone';
import { stubApi } from '../../test-support/stubApi';
import { PASSWORD_SIGN_IN_TEST_IDS as IDS } from './testIds';

const ROUTE = '/api/signin/password';
const passwordOn = { '/api/signin/options': { json: { google: true, password: true } } };
const REFUSED = 'That email and password don’t match an account on this server.';

test('email link hidden while password sign-in is off', async ({ mount, page }) => {
  await stubApi(page, { '/api/signin/options': { json: { google: true, password: false } } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/signin' } });
  await expect(page.getByTestId('signin-google')).toBeVisible();
  await expect(page.getByTestId(IDS.reveal)).toHaveCount(0);
  await expect(page.getByTestId(IDS.form)).toHaveCount(0);
});

test('email link reveals the form and focuses the email field', async ({ mount, page }) => {
  await stubApi(page, passwordOn);
  await mount(<AppRoutes />, { hooksConfig: { route: '/signin' } });
  const reveal = page.getByTestId(IDS.reveal);
  await expect(reveal).toHaveText('Sign in with email');
  await expect(page.getByTestId(IDS.form)).toHaveCount(0);
  await reveal.click();
  await expect(page.getByTestId(IDS.form)).toBeVisible();
  await expect(page.getByTestId(IDS.email)).toBeFocused();
  await expect(page.getByTestId(IDS.password)).toHaveAttribute('type', 'password');
  await expect(page.getByTestId('signin-google')).toBeVisible();
});

test('password only: the link shows and not-set-up does not', async ({ mount, page }) => {
  await stubApi(page, { '/api/signin/options': { json: { google: false, password: true } } });
  await mount(<AppRoutes />, { hooksConfig: { route: '/signin' } });
  await expect(page.getByTestId(IDS.reveal)).toBeVisible();
  await expect(page.getByTestId('signin-not-set-up')).toHaveCount(0);
  await expect(page.getByTestId('signin-google')).toHaveCount(0);
});

test('signing in posts the form and follows the returnTo the server answers', async ({
  mount,
  page,
}) => {
  const returnTo = '/app/sign-in?challenge=abc&state=xyz&device=Phone';
  let posted: unknown = null;
  await stubApi(page, passwordOn);
  await page.route(`**${ROUTE}`, (route) => {
    posted = route.request().postDataJSON();
    return route.fulfill({ json: { returnTo } });
  });
  await page.route('**/app/sign-in?*', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<p>confirm</p>' }),
  );
  await mount(<AppRoutes />, {
    hooksConfig: { route: `/signin?returnTo=${encodeURIComponent(returnTo)}` },
  });
  await page.getByTestId(IDS.reveal).click();
  await page.getByTestId(IDS.email).fill('review@example.com');
  await page.getByTestId(IDS.password).fill('test-password');
  await page.getByTestId(IDS.submit).click();
  await expect(page).toHaveURL(new RegExp(`${returnTo.replace(/[?]/g, '\\?')}$`));
  expect(posted).toEqual({ email: 'review@example.com', password: 'test-password', returnTo });
});

test('a refused sign-in shows the server message and keeps the form', async ({ mount, page }) => {
  await stubApi(page, {
    ...passwordOn,
    [ROUTE]: { status: 401, json: { error: 'sign_in_refused', message: REFUSED } },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: '/signin?returnTo=%2Fdecks' } });
  await page.getByTestId(IDS.reveal).click();
  await page.getByTestId(IDS.email).fill('someone@example.com');
  await page.getByTestId(IDS.password).fill('wrong');
  await page.getByTestId(IDS.submit).click();
  const error = page.getByTestId(IDS.error);
  await expect(error).toHaveText(REFUSED);
  await expect(error).toBeFocused();
  await expect(page.getByTestId('signin-page')).toBeVisible();
  await expect(page.getByTestId(IDS.submit)).toBeEnabled();
  await expect(page.getByTestId(IDS.email)).toHaveValue('someone@example.com');
});

test('too many attempts says to wait', async ({ mount, page }) => {
  await stubApi(page, {
    ...passwordOn,
    [ROUTE]: { status: 429, json: { error: 'too_many_attempts' } },
  });
  await mount(<AppRoutes />, { hooksConfig: { route: '/signin' } });
  await page.getByTestId(IDS.reveal).click();
  await page.getByTestId(IDS.email).fill('review@example.com');
  await page.getByTestId(IDS.password).fill('test-password');
  await page.getByTestId(IDS.submit).click();
  await expect(page.getByTestId(IDS.error)).toHaveText(
    'Too many attempts. Wait a minute, then try again.',
  );
});

test.describe('on a phone', () => {
  test.use(PHONE);

  test('the link that opens the form is big enough for a finger', async ({ mount, page }) => {
    await stubApi(page, passwordOn);
    await mount(<AppRoutes />, { hooksConfig: { route: '/signin' } });
    await expectTouchSize(page.getByTestId(IDS.reveal));
  });
});
