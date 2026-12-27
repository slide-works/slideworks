import { expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';

// What phone tests share: `test.use(PHONE)` makes a spec (or a describe) a touch screen. hasTouch is what makes
// (pointer: coarse) match in this Playwright's Chromium. isMobile does not, and with it the CT page, which has no
// viewport meta tag, is laid out 980 px wide, so it is left out.
export const PHONE = { hasTouch: true, viewport: { width: 360, height: 740 } };
export const SMALL_PHONE = { hasTouch: true, viewport: { width: 320, height: 568 } };
export const SIDEWAYS = { hasTouch: true, viewport: { width: 740, height: 360 } };

export const pageWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);

// Text measured in the fallback font is narrower or wider than the one people see.
export const fontsLoaded = (page: Page) =>
  page.evaluate(async () => void (await document.fonts.ready));

// The document is never wider than the screen, so nothing can be reached only by dragging the page sideways.
export async function expectNoSidewaysScroll(page: Page) {
  expect(await pageWidth(page)).toBeLessThanOrEqual(page.viewportSize()!.width);
}

export async function expectTouchSize(locator: Locator) {
  await expect(locator).toBeVisible();
  const box = (await locator.boundingBox())!;
  // A hair under 44 is rounding.
  expect(box.width).toBeGreaterThanOrEqual(43.9);
  expect(box.height).toBeGreaterThanOrEqual(43.9);
}

// On screen with nothing drawn over it, so the pinned foot does not hide it.
export async function expectUncovered(locator: Locator) {
  await expect(locator).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() =>
      locator.evaluate((el) => {
        const { left, right, top, bottom } = el.getBoundingClientRect();
        return [top + 2, bottom - 2].every((y) =>
          el.contains(document.elementFromPoint((left + right) / 2, y)),
        );
      }),
    )
    .toBe(true);
}

// `button` is on screen as the dialog opens, nothing is cut off sideways, and neither the dialog nor a list in it
// scrolls further than what it shows: hidden text that escapes a list would leave blank space to scroll into.
export async function expectDialogFits(dialog: Locator, button: Locator) {
  await expect(button).toBeInViewport({ ratio: 1 });
  const overflow = await dialog.evaluate((root) => {
    const scrolls = [root, ...root.querySelectorAll('*')].filter(
      (box) =>
        !box.matches('input, textarea, select') &&
        (box === root || /auto|scroll/.test(getComputedStyle(box).overflowY)),
    );
    // The lowest point of what is drawn inside `element`. What a box clips or scrolls counts as that box alone, and
    // text for screen readers only (1 px) does not count.
    const lowest = (element: Element): number => {
      let bottom = 0;
      for (const node of element.childNodes) {
        if (node instanceof Text) {
          const range = document.createRange();
          range.selectNodeContents(node);
          bottom = Math.max(bottom, range.getBoundingClientRect().bottom);
        } else if (node instanceof Element) {
          const style = getComputedStyle(node);
          if (style.display === 'none' || style.position === 'fixed') continue;
          const rect = node.getBoundingClientRect();
          if (rect.width > 1 || rect.height > 1)
            bottom = Math.max(bottom, rect.bottom + parseFloat(style.marginBottom));
          if (style.overflowY === 'visible') bottom = Math.max(bottom, lowest(node));
        }
      }
      return bottom;
    };
    // How far a button, link or field sticks out sideways from a box around it that hides what doesn't fit.
    const cut = (control: Element): number => {
      if (!control.checkVisibility({ visibilityProperty: true })) return 0;
      const { left, right, width } = control.getBoundingClientRect();
      // Text for screen readers only.
      if (width <= 1) return 0;
      let worst = 0;
      let position = getComputedStyle(control).position;
      for (let box = control.parentElement; box && root.contains(box); box = box.parentElement) {
        const style = getComputedStyle(box);
        // A box that does not hold an absolutely placed element does not clip it.
        if (position === 'absolute' && style.position === 'static') continue;
        position = style.position;
        if (!/hidden|clip/.test(style.overflowX)) continue;
        const from = box.getBoundingClientRect().left + box.clientLeft;
        worst = Math.max(worst, from - left, right - (from + box.clientWidth));
      }
      return worst;
    };
    const { left, right } = root.getBoundingClientRect();
    return {
      cutOff: Math.max(
        0,
        ...[...root.querySelectorAll('a[href], button, input, select, textarea')].map(cut),
      ),
      offScreen: Math.max(-left, right - document.documentElement.clientWidth, 0),
      sideways: Math.max(0, ...scrolls.map((box) => box.scrollWidth - box.clientWidth)),
      blank: Math.max(
        0,
        ...scrolls
          .filter((box) => box.scrollHeight > box.clientHeight)
          .map((box) => {
            // Measured at the end, where a pinned foot is back in its own place.
            const from = box.scrollTop;
            box.scrollTop = box.scrollHeight;
            const top = box.getBoundingClientRect().top + box.clientTop - box.scrollTop;
            const content = lowest(box) - top + parseFloat(getComputedStyle(box).paddingBottom);
            const extra = box.scrollHeight - content;
            box.scrollTop = from;
            return extra;
          }),
      ),
    };
  });
  expect(overflow.offScreen, 'the dialog is wider than the screen').toBeLessThanOrEqual(0.5);
  expect(overflow.sideways, 'something in the dialog scrolls sideways').toBeLessThanOrEqual(0);
  expect(overflow.cutOff, 'a button, link or field is cut off sideways').toBeLessThanOrEqual(0.5);
  // Rounding leaves a pixel or two.
  expect(overflow.blank, 'the dialog or a list scrolls into blank space').toBeLessThanOrEqual(2);
}
