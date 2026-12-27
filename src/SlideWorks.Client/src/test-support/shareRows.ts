import { expect } from '@playwright/experimental-ct-react';
import type { Locator } from 'playwright/test';

// The rows of a share list are whole: no text or control sticks out of its row or is clipped, a name has room to be
// read (not a letter a line), and each access list is wide enough for its choice.
export async function expectShareRowsWhole(dialog: Locator) {
  const faults = await dialog.evaluate((root) =>
    [
      ...root.querySelectorAll(
        '[data-testid="sharing-owner"], [data-testid="sharing-person"], [data-testid="sharing-team"]',
      ),
    ].flatMap((row) => {
      const id = row.getAttribute('data-testid')!;
      const edges = row.getBoundingClientRect();
      const found: string[] = [];
      for (const el of row.querySelectorAll<HTMLElement>('b, span, div, button, select')) {
        const box = el.getBoundingClientRect();
        if (box.width <= 1) continue;
        const what = `${id} ${el.getAttribute('data-testid') ?? el.tagName}`;
        if (box.left < edges.left - 0.5 || box.right > edges.right + 0.5)
          found.push(`${what} sticks out`);
        if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth) found.push(`${what} is clipped`);
        // The column of names, or the owner's label beside it.
        if (el.tagName === 'B' && box.width < 100) found.push(`${what} has ${box.width}px`);
        if (el instanceof HTMLSelectElement) {
          const given = el.style.cssText;
          el.style.cssText = 'width: max-content; min-width: 0; flex: none';
          const needed = el.getBoundingClientRect().width;
          el.style.cssText = given;
          if (box.width < needed - 0.5) found.push(`${what} is narrower than its choice`);
        }
      }
      return found;
    }),
  );
  expect(faults).toEqual([]);
}
