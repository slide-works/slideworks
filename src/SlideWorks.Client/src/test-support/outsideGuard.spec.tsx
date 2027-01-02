import { test, expect } from '@playwright/experimental-ct-react';

// What playwright/outsideGuard.ts promises (SW-2190). The first three must fail: if the guard stops working, they pass,
// and Playwright reports that as an error.
const OUTSIDE = 'http://outside.invalid/collect';

test.fail('OutsideGuard_WhenAPageFetchesAnOutsideAddress_ShouldFailTheTest', async ({ page }) => {
  await page.evaluate((url) => fetch(url, { mode: 'no-cors' }).catch(() => undefined), OUTSIDE);
});

test.fail('OutsideGuard_WhenTheAddressIsHttps_ShouldFailTheTest', async ({ page }) => {
  await page.evaluate(
    (url) => fetch(url, { mode: 'no-cors' }).catch(() => undefined),
    OUTSIDE.replace('http:', 'https:'),
  );
});

// A page.route misses this one.
test.fail('OutsideGuard_WhenARequestIsSentAsThePageIsLeft_ShouldFailTheTest', async ({ page }) => {
  await page.evaluate((url) => {
    addEventListener('pagehide', () => void fetch(url, { mode: 'no-cors', keepalive: true }));
  }, OUTSIDE);
  await page.goto('about:blank');
  // The request is on its way: give it until the guard has thrown.
  await new Promise((resolve) => setTimeout(resolve, 2000));
});

test('OutsideGuard_WhenTheAddressIsAFixturesMadeUpServer_ShouldRefuseItAndLetTheTestPass', async ({
  page,
}) => {
  const outcome = await page.evaluate(() =>
    fetch('https://slideworks.example/avatars/sam.png', { mode: 'no-cors' }).then(
      () => 'reached',
      () => 'refused',
    ),
  );
  expect(outcome).toBe('refused');
});

test('OutsideGuard_WhenTheTestAnswersTheAddressItself_ShouldLetItPass', async ({ page }) => {
  await page.route(OUTSIDE, (route) => route.fulfill({ body: 'answered' }));
  const text = await page.evaluate((url) => fetch(url).then((answer) => answer.text()), OUTSIDE);
  expect(text).toBe('answered');
});
