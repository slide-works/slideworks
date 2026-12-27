import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../AppRoutes';
import { consent, me } from '../test-support/fixtures/screens';
import { PHONE, SIDEWAYS, expectUncovered, fontsLoaded } from '../test-support/phone';
import { stubApi } from '../test-support/stubApi';
import { openRoute } from '../test-support/phoneRoutes';

test.use(PHONE);

test('the consent page has no section and no divider on a phone', async ({ mount, page }) => {
  await openRoute(mount, page, '/oauth/consent', 360);

  await expect(page.getByTestId('user-menu-button')).toBeVisible();
  await expect(page.getByTestId('shell-section')).toHaveCount(0);
});

test.describe('sideways', () => {
  test.use(SIDEWAYS);

  test('Consent_OnASidewaysPhone_ShouldShowAllow', async ({ mount, page }) => {
    const clientName = 'The quarterly planning assistant of the platform engineering group '.repeat(
      2,
    );
    await stubApi(page, {
      '/api/me': { json: me },
      '/api/oauth/consent/req_123': { json: { ...consent, clientName } },
    });
    await mount(<AppRoutes />, { hooksConfig: { route: '/oauth/consent?request=req_123' } });
    const allow = page.getByTestId('consent-allow');
    await expect(allow).toBeVisible();
    await fontsLoaded(page);

    await expectUncovered(allow);
    await expectUncovered(page.getByTestId('consent-deny'));
    const buttons = (await allow.boundingBox())!;
    for (const id of ['consent-title', 'consent-client-name', 'consent-scope']) {
      const text = page.getByTestId(id);
      await expectUncovered(text);
      const box = (await text.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(buttons.y);
    }
  });
});
