import { expect, test } from '@playwright/experimental-ct-react';
import { PhoneProbe } from '../test-support/PhoneProbe';
import { PHONE } from '../test-support/phone';

test.describe('a tablet', () => {
  test.use({ ...PHONE, viewport: { width: 768, height: 1024 } });

  test('UsePhone_WhenATabletOrASmallComputerWindow_ShouldBeFalse', async ({ mount, page }) => {
    await mount(<PhoneProbe />);
    const phone = page.getByLabel('Phone');
    await expect(phone).toHaveText('false');
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(phone).toHaveText('false');
  });
});

test.describe('a small window on a computer', () => {
  test.use({ viewport: PHONE.viewport });

  test('UsePhone_WhenATabletOrASmallComputerWindow_ShouldBeFalse', async ({ mount, page }) => {
    await mount(<PhoneProbe />);
    const phone = page.getByLabel('Phone');
    await expect(phone).toHaveText('false');
    await page.setViewportSize({ width: 900, height: 450 });
    await expect(phone).toHaveText('false');
  });
});

test.describe('a phone', () => {
  test.use(PHONE);

  test('UsePhone_WhenThePhoneTurns_ShouldStayTrue', async ({ mount, page }) => {
    await mount(<PhoneProbe />);
    const phone = page.getByLabel('Phone');
    await expect(phone).toHaveText('true');
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(phone).toHaveText('true');
  });
});
