import type { Page } from 'playwright/test';

// What a person can see on the phone remote. Playwright scrolls to what it taps, so "visible" does not say this.

// The notes box as it is in view, cut by the screen and by every box that scrolls around it, and the lines of notes
// wholly inside that.
export const notesInView = (page: Page) =>
  page.getByTestId('speaker-notes').evaluate((notes) => {
    let { top, bottom } = notes.getBoundingClientRect();
    top = Math.max(top, 0);
    bottom = Math.min(bottom, window.innerHeight);
    for (let box = notes.parentElement; box; box = box.parentElement) {
      const style = getComputedStyle(box);
      if (style.overflowY === 'visible' || style.display === 'contents') continue;
      const around = box.getBoundingClientRect();
      top = Math.max(top, around.top);
      bottom = Math.min(bottom, around.bottom);
    }
    const lines = new Set<number>();
    for (const block of notes.querySelectorAll('p, li')) {
      const range = document.createRange();
      range.selectNodeContents(block);
      for (const line of range.getClientRects())
        if (line.top >= top && line.bottom <= bottom) lines.add(Math.round(line.top));
    }
    return { height: Math.max(0, Math.round(bottom - top)), lines: lines.size };
  });

// How many points of the slide preview, as far as it is in view, have something else drawn on them.
export const previewCovered = (page: Page) =>
  page.getByTestId('speaker-now').evaluate((preview) => {
    const { left, right, ...box } = preview.getBoundingClientRect().toJSON() as DOMRect;
    let { top, bottom } = box;
    top = Math.max(top, 0);
    bottom = Math.min(bottom, window.innerHeight);
    for (let parent = preview.parentElement; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      if (style.overflowY === 'visible' || style.display === 'contents') continue;
      const around = parent.getBoundingClientRect();
      top = Math.max(top, around.top);
      bottom = Math.min(bottom, around.bottom);
    }
    let covered = 0;
    for (let row = 0; row <= 20; row++)
      for (let column = 0; column <= 6; column++) {
        const x = left + 2 + ((right - left - 4) * column) / 6;
        const y = top + 2 + ((bottom - top - 4) * row) / 20;
        if (bottom - top > 4 && !preview.contains(document.elementFromPoint(x, y))) covered++;
      }
    return covered;
  });
