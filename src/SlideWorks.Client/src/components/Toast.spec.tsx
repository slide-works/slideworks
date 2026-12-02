import { test, expect } from '@playwright/experimental-ct-react';
import { ToastProbe } from '../test-support/ToastProbe';

const FIRST = 'Saved.';
const SECOND = 'Removed. That pair now uses the default.';

test('toast replaces the previous toast', async ({ mount, page }) => {
  await page.clock.install();
  await mount(<ToastProbe messages={[FIRST, SECOND]} />);
  await expect(page.getByRole('status')).toHaveText('');

  await page.getByRole('button', { name: `Say ${FIRST}` }).click();
  await expect(page.getByRole('status')).toHaveText(FIRST);
  await page.clock.fastForward(2000);
  await page.getByRole('button', { name: `Say ${SECOND}` }).click();

  await expect(page.getByRole('status')).toHaveText(SECOND);
  // The second toast has its own 3 s: the first one's timer no longer counts.
  await page.clock.fastForward(2000);
  await expect(page.getByRole('status')).toHaveText(SECOND);
  await page.clock.fastForward(1100);
  await expect(page.getByRole('status')).toHaveText('');
});

test('the same message twice starts a fresh toast', async ({ mount, page }) => {
  await page.clock.install();
  await mount(<ToastProbe messages={[FIRST]} />);

  await page.getByRole('button', { name: `Say ${FIRST}` }).click();
  await page.clock.fastForward(2000);
  await page.getByRole('button', { name: `Say ${FIRST}` }).click();
  await page.clock.fastForward(2000);

  await expect(page.getByRole('status')).toHaveText(FIRST);
  await page.clock.fastForward(1100);
  await expect(page.getByRole('status')).toHaveText('');
});
