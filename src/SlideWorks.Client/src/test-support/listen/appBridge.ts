import type { Page } from 'playwright/test';

// Makes the page look like it runs inside the app (C7): the flag and a ReactNativeWebView whose postMessage records what
// the page posts. Call before mount.
export async function installAppBridge(page: Page): Promise<void> {
  // A string, not a function: the test transform names inner functions with a helper the page doesn't have.
  await page.addInitScript(`
    window.__appPosts = [];
    window.slideWorksApp = { bridge: 1 };
    window.ReactNativeWebView = { postMessage: function (m) { window.__appPosts.push(JSON.parse(m)); } };
  `);
  // The component-test page is already loaded when the test starts; an init script only applies to the next load.
  await page.reload();
}

export const appPosts = (page: Page): Promise<{ type: string }[]> =>
  page.evaluate(() => (window as unknown as { __appPosts: { type: string }[] }).__appPosts);

// What the app sends the page: a listenState, as the native side posts it on window.
export async function sendListenState(page: Page, status: string): Promise<void> {
  await page.evaluate((s) => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({
          type: 'listenState',
          status: s,
          readingSeq: null,
          nextSeq: null,
          skipped: 0,
          skippedAt: null,
        }),
      }),
    );
  }, status);
}
