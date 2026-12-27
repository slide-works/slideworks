import { test, expect } from '@playwright/experimental-ct-react';
import { presenterView } from '../../test-support/fixtures/presenting';
import { expectNoSidewaysScroll } from '../../test-support/phone';
import { SpeakerNotes } from './SpeakerNotes';

for (const width of [360, 820]) {
  test(`SpeakerNotes_WithALongWordAt${width}_ShouldWrapItInsideTheBox`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 640 });
    const view = presenterView();
    const word = 'https://example.com/'.padEnd(300, 'x');
    view.slides[0].notes = `Read this:\n\n- ${word}\n\n${word}`;
    await mount(<SpeakerNotes view={view} slide={1} step={0} lastKnown={false} />);

    const notes = page.getByTestId('speaker-notes');
    await expect(notes).toContainText(word);
    expect(await notes.evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0);
    await expectNoSidewaysScroll(page);
  });
}
