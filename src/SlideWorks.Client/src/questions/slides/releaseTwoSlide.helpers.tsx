// What the specs of the grid, guess and pin slides share.
import type { Page } from 'playwright/test';
import type { ComponentProps } from 'react';
import { SlideRenderer } from '../../slides/SlideRenderer';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';

export function slide<L extends 'grid' | 'guess' | 'pin'>(layout: L, slots: unknown) {
  const props = {
    slide: { number: 1, layout, part: null, deepDive: false, slots },
    deck: {
      title: 'Ship smaller',
      author: 'Sam Rivera',
      parts: [],
      deepDives: [],
      look: lookViewOf('talk', 'cobalt'),
    },
    total: 1,
    step: 0,
  } as ComponentProps<typeof SlideRenderer>;
  return <SlideRenderer {...props} />;
}

export const picture = (page: Page, width: number, height: number) =>
  page.route('**/api/images/**', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="teal"/></svg>`,
    }),
  );

// Whether everything in the slide's body is inside it.
export const overflows = (page: Page) =>
  page.locator('.sw-body').evaluate(async (body) => {
    await document.fonts.ready;
    const box = body.getBoundingClientRect();
    const all = Array.from(body.querySelectorAll('*'));
    if (all.length === 0) throw new Error('the body drew nothing');
    return all.filter((element) => {
      const inner = element.getBoundingClientRect();
      return (
        inner.bottom > box.bottom + 1 ||
        inner.right > box.right + 1 ||
        inner.top < box.top - 1 ||
        inner.left < box.left - 1
      );
    }).length;
  });
