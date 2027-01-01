import { test, expect } from '@playwright/experimental-ct-react';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { SLOTS } from '../../test-support/fixtures/layoutSlots/wheel';
import { SlideRenderer } from '../SlideRenderer';
import type { SlideDeck } from '../slots';
import { WHEEL_SLIDE_TEST_IDS as IDS } from './wheelTestIds';

test.use({ viewport: { width: 1920, height: 1080 } });

const deck: SlideDeck = {
  title: 'Guardrails workshop',
  author: 'Sam Rivera',
  parts: [],
  look: lookViewOf('talk', 'cobalt'),
  deepDives: [],
};

test('a wheel slide mounts its headline and the wheel’s place', async ({ mount, page }) => {
  await mount(
    <SlideRenderer
      slide={{ number: 3, layout: 'wheel', part: null, deepDive: false, slots: SLOTS }}
      deck={deck}
      total={5}
      step={0}
    />,
  );

  await expect(page.getByTestId(IDS.headline)).toHaveText(SLOTS.headline);
  await expect(page.getByTestId(IDS.drawing)).toBeVisible();
});

test('a slide of that name with other slots draws no entries', async ({ mount, page }) => {
  const slots = { headline: 'A template’s own wheel', entries: 'Plan, build, learn' };
  await mount(
    <SlideRenderer
      slide={{ number: 3, layout: 'wheel', part: null, deepDive: false, slots } as never}
      deck={deck}
      total={5}
      step={0}
    />,
  );

  await expect(page.getByTestId(IDS.headline)).toHaveText(slots.headline);
  await expect(page.getByTestId(IDS.drawing)).toBeVisible();
  await expect(page.getByTestId(IDS.drawing).getByRole('listitem')).toHaveCount(0);
});
