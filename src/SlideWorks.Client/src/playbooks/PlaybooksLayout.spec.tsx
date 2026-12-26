import { test, expect } from '@playwright/experimental-ct-react';
import { stubPlaybooksApi } from '../test-support/stubPlaybooksApi';
import { LocationProbe } from '../test-support/LocationProbe';
import { PlaybooksLayout } from './PlaybooksLayout';
import { PLAYBOOKS_TEST_IDS } from './testIds';

const layout = (
  <LocationProbe>
    <PlaybooksLayout />
  </LocationProbe>
);

test.describe('PlaybooksLayout', () => {
  test('tabs carry their counts, read again on each move', async ({ mount, page }) => {
    await stubPlaybooksApi(page, {
      counts: [{ json: { playbooks: 0, pages: 100 } }, { json: { playbooks: 1, pages: 100 } }],
    });
    await mount(layout, { hooksConfig: { route: '/playbooks' } });
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.tabCount('playbooks'))).toHaveText('0');
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.tabCount('pages'))).toHaveText('100');

    await page.getByRole('link', { name: /^Pages/ }).click();
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.tabCount('playbooks'))).toHaveText('1');
  });

  test('a tab is read as its name, a space, its count', async ({ mount, page }) => {
    await stubPlaybooksApi(page, { counts: { json: { playbooks: 5, pages: 6 } } });
    await mount(layout, { hooksConfig: { route: '/playbooks' } });
    await expect(page.getByRole('link', { name: 'Playbooks 5', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Pages 6', exact: true })).toBeVisible();
  });

  test('the tabs wrap on a narrow phone with large text', async ({ mount, page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await stubPlaybooksApi(page, { counts: { json: { playbooks: 100, pages: 100 } } });
    await mount(layout, { hooksConfig: { route: '/playbooks' } });
    await expect(page.getByTestId(PLAYBOOKS_TEST_IDS.tabCount('pages'))).toBeVisible();
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    const tabs = page.getByRole('navigation', { name: 'Playbooks' });
    expect(await tabs.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  });

  test('tabs mark the current one', async ({ mount, page }) => {
    await mount(layout, { hooksConfig: { route: '/playbooks' } });
    const playbooks = page.getByRole('link', { name: 'Playbooks' });
    const pages = page.getByRole('link', { name: 'Pages' });

    await expect(playbooks).toHaveAttribute('aria-current', 'page');
    await expect(pages).not.toHaveAttribute('aria-current', 'page');

    await pages.click();
    await expect(page.getByTestId('location')).toHaveText('/playbooks/pages');
    await expect(pages).toHaveAttribute('aria-current', 'page');
    await expect(playbooks).not.toHaveAttribute('aria-current', 'page');

    await playbooks.click();
    await expect(page.getByTestId('location')).toHaveText('/playbooks');
    await expect(playbooks).toHaveAttribute('aria-current', 'page');
  });
});
