import { expect } from '@playwright/experimental-ct-react';
import type { Locator } from 'playwright/test';

// What a finger taps in a presenter panel. A checkbox's target is its label.
const CONTROLS = 'button, [role="menuitemradio"], label:has(input[type="checkbox"])';

// Every control in the panel is at least 44 by 44 px, and two in one row are at least 8 px apart. A menu's items lie
// over the rest, so they are held to their size alone.
export async function expectFingerControls(panel: Locator) {
  const controls = await panel.locator(CONTROLS).evaluateAll((elements) =>
    elements.map((el) => {
      const { left, right, top, bottom, width, height } = el.getBoundingClientRect();
      const name = el.getAttribute('aria-label') ?? el.textContent;
      const inMenu = el.getAttribute('role') === 'menuitemradio';
      return { name, inMenu, left, right, top, bottom, width, height };
    }),
  );
  expect(controls.length).toBeGreaterThan(0);
  for (const control of controls) {
    expect(control.width, `${control.name} width`).toBeGreaterThanOrEqual(44);
    expect(control.height, `${control.name} height`).toBeGreaterThanOrEqual(44);
  }
  const inRows = controls.filter((control) => !control.inMenu);
  for (const a of inRows)
    for (const b of inRows) {
      const sameRow = a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
      if (sameRow && b.left > a.left)
        expect(b.left - a.right, `${a.name} and ${b.name}`).toBeGreaterThanOrEqual(7.5);
    }
}

// Nothing in the panel sticks out of it, and nothing is cut off.
export async function expectAllInside(panel: Locator) {
  const faults = await panel.evaluate((root) => {
    const bounds = root.getBoundingClientRect();
    return [...root.querySelectorAll<HTMLElement>('*')]
      .filter((el) => el.closest('.sr-only') === null && el.getClientRects().length > 0)
      .filter((el) => {
        const { left, right } = el.getBoundingClientRect();
        const outside = left < bounds.left - 0.5 || right > bounds.right + 0.5;
        const cut =
          el.scrollWidth - el.clientWidth > 1 && getComputedStyle(el).overflowX !== 'visible';
        return outside || cut;
      })
      .map((el) => `${el.tagName} ${el.textContent}`);
  });
  expect(faults).toEqual([]);
}
