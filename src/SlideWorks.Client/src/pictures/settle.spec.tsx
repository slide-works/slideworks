import { test, expect } from '@playwright/experimental-ct-react';
import type { LookView } from '../api/types';
import sampleDeck from '@contracts/sample-deck.json' with { type: 'json' };
import { SettleProbe } from '../test-support/SettleProbe';

const look = sampleDeck.look as unknown as LookView;

// Built font files carry a hash in their names in a build and none in the dev server; the family, script and weight are
// in both.
const LATIN_EXT_400 = '**/*inter-latin-ext-400-normal*.woff2';

test('a picture is not measured while a font its late text uses is still loading', async ({
  mount,
  page,
}) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(LATIN_EXT_400, async (route) => {
    await gate;
    await route.continue();
  });
  const asked = page.waitForRequest(LATIN_EXT_400);
  const component = await mount(<SettleProbe look={look} text="Łódź harbour" />);
  const root = component;
  // The text arrives after the drawing has settled, in a face nothing had asked for, which is then held back.
  expect((await asked).url()).toContain('inter-latin-ext-400-normal');
  await expect(root).toHaveAttribute('data-state', 'waiting');
  release();
  await expect(root).toHaveAttribute('data-state', 'fits');
});
