import { expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { fontsLoaded } from '../test-support/phone';

// Beside i18nFit.ts (S1's): the same two checks over every box that carries a test id as well as every control, and
// over the accessible names and placeholders as well as the visible text. Measured in the page.

const BOXES = '[data-testid], button, a, [role="button"], [role="tab"], [role="option"]';

// Every visible box holds its own words: scrollWidth and scrollHeight are within the client box by 1 px (the contract).
// A box that scrolls on purpose (overflow auto or scroll) is not a clipped word, so it is left out.
export async function crampedBoxes(page: Page): Promise<string[]> {
  return page.evaluate((selector) => {
    const found: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
      if (el instanceof SVGElement) continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      if (el.clientWidth === 0 || el.clientHeight === 0) continue;
      if (style.overflow === 'auto' || style.overflow === 'scroll') continue;
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
        found.push(
          `${el.dataset.testid ?? el.tagName}: ${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}`,
        );
      }
    }
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth)
      found.push(`page scrolls sideways by ${root.scrollWidth - root.clientWidth}`);
    return found;
  }, BOXES);
}

// No visible line, aria-label, placeholder, title or alt keeps a `{`, `}` or `#` of an ICU template that skipped
// formatting.
// The big screen's version, for display type set on a tight line-height. A line box there is taller than its CSS box by a
// few px in every language (English included), so a box that does not clip may run over its own height as long as its
// words stay inside the nearest ancestor that does clip (or the page). Every box is strict (+1 px) on width, and a box
// that clips (overflow hidden or clip) is strict on height too: a word cut off at the bottom is a misfit.
export async function crampedScreenBoxes(page: Page): Promise<string[]> {
  return page.evaluate((selector) => {
    const found: string[] = [];
    const clips = (style: CSSStyleDeclaration) => style.overflowY !== 'visible';
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
      if (el instanceof SVGElement) continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none') continue;
      if (el.clientWidth === 0 || el.clientHeight === 0) continue;
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') continue;
      const label = `${el.dataset.testid ?? el.tagName}: ${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}`;
      if (el.scrollWidth > el.clientWidth + 1) found.push(label);
      else if (el.scrollHeight > el.clientHeight + 1) {
        if (clips(style)) found.push(label);
        else {
          const rect = el.getBoundingClientRect();
          const bottom = rect.top + (el.scrollHeight * rect.height) / el.clientHeight;
          let limit = document.documentElement.clientHeight;
          for (let up = el.parentElement; up; up = up.parentElement) {
            if (clips(getComputedStyle(up))) {
              limit = up.getBoundingClientRect().bottom;
              break;
            }
          }
          if (bottom > limit + 1)
            found.push(`${label} runs past its clip by ${Math.round(bottom - limit)}`);
        }
      }
    }
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth)
      found.push(`page scrolls sideways by ${root.scrollWidth - root.clientWidth}`);
    return found;
  }, BOXES);
}

export async function templateText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const bad = (text: string) => /[{}#]/.test(text);
    for (const line of document.body.innerText.split('\n')) if (bad(line)) out.push(line);
    for (const el of Array.from(
      document.querySelectorAll('[aria-label], [placeholder], [title], [alt]'),
    ))
      for (const name of ['aria-label', 'placeholder', 'title', 'alt']) {
        const value = el.getAttribute(name);
        if (value !== null && bad(value)) out.push(`${name}: ${value}`);
      }
    return out;
  });
}

export const expectNoCrampedBoxes = async (page: Page) =>
  expect(await crampedBoxes(page)).toEqual([]);
export const expectNoTemplateWords = async (page: Page) =>
  expect(await templateText(page)).toEqual([]);
// Measured in the fonts the slide is drawn in, not in the fallback that stands in while they load.
export const expectNoCrampedScreenBoxes = async (page: Page) => {
  await fontsLoaded(page);
  expect(await crampedScreenBoxes(page)).toEqual([]);
};
