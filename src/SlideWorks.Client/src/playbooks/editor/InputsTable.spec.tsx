import { test, expect } from '@playwright/experimental-ct-react';
import { InputsTableHarness } from './testing/InputsTableHarness';
import type { PlaybookInput } from '../types';

const one: PlaybookInput = {
  name: 'sprint',
  description: 'Which sprint',
  required: true,
  example: 'Sprint 10',
};

test.describe('InputsTable', () => {
  test('adds and removes inputs', async ({ mount, page }) => {
    await mount(<InputsTableHarness start={[one]} />);
    await expect(page.getByLabel('Input 1 name')).toHaveValue('sprint');

    await page.getByRole('button', { name: '+ Add input' }).click();
    await page.getByLabel('Input 2 name').fill('team');
    await page.getByLabel('Input 2 required').uncheck();
    await expect(page.getByLabel('Input 2 name')).toHaveValue('team');

    await page.getByRole('button', { name: 'Remove input 1' }).click();
    await expect(page.getByLabel('Input 2 name')).toHaveCount(0);
    await expect(page.getByLabel('Input 1 name')).toHaveValue('team');
    await expect(page.getByLabel('Input 1 required')).not.toBeChecked();
  });

  test('flags a duplicate input name', async ({ mount, page }) => {
    await mount(<InputsTableHarness start={[one, { ...one, name: '' }]} />);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.getByLabel('Input 2 name').fill('sprint');
    await expect(page.getByRole('alert')).toHaveText(
      'Input names use lowercase letters, digits and underscores, and each name is used once.',
    );
    await page.getByLabel('Input 2 name').fill('sprint_2');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('opens a folded input at the first tap, and with Enter', async ({ mount, page }) => {
    await page.setViewportSize({ width: 360, height: 700 });
    await mount(<InputsTableHarness start={[one]} />);
    const fold = page.getByRole('button', { name: 'Show input 1: sprint' });
    const name = page.getByLabel('Input 1 name');
    await expect(name).toBeHidden();
    await fold.click();
    await expect(fold).toHaveAttribute('aria-expanded', 'true');
    await expect(name).toBeVisible();
    await fold.click();
    await expect(name).toBeHidden();

    await fold.press('Enter');
    await expect(name).toBeVisible();
  });
});
