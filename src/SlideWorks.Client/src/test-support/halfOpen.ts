import type { CDPSession, Page } from 'playwright/test';

// Chromium pretends to be a foldable held half open: the media queries and env(viewport-segment-*) report a fold across
// the middle. Playwright has no call of its own for it, so this speaks to the browser (CDP).

const sessions = new WeakMap<Page, CDPSession>();

// The fold as the page sees it: the height of the upper half, and where the lower one begins.
export type Fold = { upper: number; lower: number };

async function override(
  page: Page,
  size: { width: number; height: number },
  displayFeature?: { orientation: 'horizontal'; offset: number; maskLength: number },
) {
  let session = sessions.get(page);
  if (!session) {
    session = await page.context().newCDPSession(page);
    sessions.set(page, session);
  }
  await session.send('Emulation.setDeviceMetricsOverride', {
    ...size,
    deviceScaleFactor: 1,
    mobile: false,
    ...(displayFeature && { displayFeature }),
  });
  // The window draws itself again a frame after the media queries answer.
  await page.evaluate(
    () => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))),
  );
}

// foldWidth is what the hinge hides, 0 for a screen that folds itself.
export async function foldHalfOpen(
  page: Page,
  size: { width: number; height: number },
  foldWidth = 0,
): Promise<Fold> {
  // Playwright's own idea of the size too, so that nothing of it puts the old one back.
  await page.setViewportSize(size);
  const upper = Math.floor((size.height - foldWidth) / 2);
  await override(page, size, { orientation: 'horizontal', offset: upper, maskLength: foldWidth });
  return { upper, lower: upper + foldWidth };
}

// Flat again. Component tests reuse one browser page, so a spec that folds calls this after each test.
export async function unfold(page: Page) {
  const session = sessions.get(page);
  if (!session) return;
  await override(page, page.viewportSize()!);
  await session.detach();
  sessions.delete(page);
}
