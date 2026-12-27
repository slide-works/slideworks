import { expect, test } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { PhoneProbe } from '../test-support/PhoneProbe';
import { PHONE } from '../test-support/phone';

// The answer is expected to stay, so it is read only after the page has drawn the new size: two frames.
async function resize(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await page.evaluate(
    () => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))),
  );
}

test.describe('a tablet', () => {
  test.use({ ...PHONE, viewport: { width: 768, height: 1024 } });

  test('UsePhone_WhenATabletOrASmallComputerWindow_ShouldBeFalse', async ({ mount, page }) => {
    await mount(<PhoneProbe />);
    const phone = page.getByLabel('Phone');
    await expect(phone).toHaveText('false');
    await resize(page, 1024, 768);
    await expect(phone).toHaveText('false');
  });
});

test.describe('a small window on a computer', () => {
  test.use({ viewport: PHONE.viewport });

  test('UsePhone_WhenATabletOrASmallComputerWindow_ShouldBeFalse', async ({ mount, page }) => {
    await mount(<PhoneProbe />);
    const phone = page.getByLabel('Phone');
    await expect(phone).toHaveText('false');
    await resize(page, 900, 450);
    await expect(phone).toHaveText('false');
  });
});

test.describe('a phone', () => {
  test.use(PHONE);

  test('UsePhone_WhenThePhoneTurns_ShouldStayTrue', async ({ mount, page }) => {
    await mount(<PhoneProbe />);
    const phone = page.getByLabel('Phone');
    await expect(phone).toHaveText('true');
    await resize(page, 844, 390);
    await expect(phone).toHaveText('true');
  });
});
