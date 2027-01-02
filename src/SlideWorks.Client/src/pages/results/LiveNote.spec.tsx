import { test, expect } from '@playwright/experimental-ct-react';
import { LiveNote } from './LiveNote';
import { RESULTS_TEST_IDS as IDS } from './testIds';

test('LiveNote_WhenLive_ShouldBeSaidOnce', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1_000);
  const component = await mount(
    <div>
      <LiveNote live />
    </div>,
  );
  const status = page.getByRole('status');
  // The status is there before its words, so that a screen reader hears them arrive.
  await expect(status).toBeEmpty();

  await page.clock.runFor(100);

  await expect(page.getByTestId(IDS.liveNote)).toHaveText(
    'This talk is still runningThese are the answers so far. They update by themselves.',
  );
  await status.evaluate((node) => {
    const changes = { count: 0 };
    Object.assign(window, { changes });
    new MutationObserver((records) => (changes.count += records.length)).observe(node, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  await component.update(
    <div>
      <LiveNote live />
    </div>,
  );
  await page.clock.runFor(100);
  expect(
    await page.evaluate(() => (window as never as { changes: { count: number } }).changes.count),
  ).toBe(0);
});

test('LiveNote_WhenNotLive_ShouldSayNothing', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1_000);
  await mount(
    <div className="grid gap-4">
      <LiveNote live={false} />
      <p data-testid="after">After</p>
    </div>,
  );

  await page.clock.runFor(100);

  await expect(page.getByRole('status')).toBeEmpty();
  await expect(page.getByTestId(IDS.liveNote)).toHaveCount(0);
  // Nothing of it takes a row, so there is no gap above what follows.
  await expect(page.getByRole('status')).toHaveCSS('position', 'absolute');
});

for (const width of [720, 360]) {
  test(`screenshot: LiveNote at ${width}`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 600 });

    const note = await mount(
      <div className="p-3">
        <LiveNote live />
      </div>,
    );

    await expect(page.getByTestId(IDS.liveNote)).toBeVisible();
    await expect(note).toHaveScreenshot(`live-note-${width}.png`);
  });
}
