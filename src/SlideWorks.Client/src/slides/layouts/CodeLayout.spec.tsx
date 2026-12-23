import { test, expect } from '@playwright/experimental-ct-react';
import { LAYOUT_SLOTS } from '../../test-support/fixtures/layoutSlots';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { deckPlay } from '../../test-support/fixtures/screens';
import { SlideRenderer } from '../SlideRenderer';
import type { SlideDeck } from '../slots';

test.use({ viewport: { width: 1920, height: 1080 } });

const deck: SlideDeck = {
  title: deckPlay.title,
  author: deckPlay.author,
  parts: [],
  look: lookViewOf('talk', 'cobalt'),
  deepDives: [],
};

// The layout is a stub for now, so this only checks that it mounts.
test('the code layout mounts', async ({ mount, page }) => {
  await mount(
    <SlideRenderer
      slide={{ number: 3, layout: 'code', part: null, deepDive: false, slots: LAYOUT_SLOTS.code }}
      deck={deck}
      total={5}
      step={0}
    />,
  );

  await expect(page.getByTestId('layout-code')).toBeVisible();
});
