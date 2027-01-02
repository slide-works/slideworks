import { expect } from '@playwright/experimental-ct-react';
import type { Locator } from 'playwright/test';

// An upload's bar: the theme's accent on its edge colour, filled as far as the upload has got.
export async function expectThemeBar(bar: Locator, filled: number) {
  await expect(bar).toHaveCSS('background-color', 'rgb(226, 229, 234)');
  const fill = bar.locator('div');
  await expect(fill).toHaveCSS('background-color', 'rgb(47, 91, 234)');
  const width = (await bar.boundingBox())!.width;
  expect((await fill.boundingBox())!.width / width).toBeCloseTo(filled, 2);
}
