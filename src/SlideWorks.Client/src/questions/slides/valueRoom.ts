import { expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import {
  QUESTION_SLIDE_TEST_IDS as IDS,
  questionTrackTestId,
  questionValueTestId,
} from './testIds';

// Each row's number as drawn, the text and not its box, ends by the rows' right edge and starts clear of its track.
export async function expectValuesClear(page: Page, count: number) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const edge = await page.getByTestId(IDS.block).boundingBox();
  for (let position = 0; position < count; position++) {
    const track = await page.getByTestId(questionTrackTestId(position)).boundingBox();
    const text = await page.getByTestId(questionValueTestId(position)).evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const { left, right, width } = range.getBoundingClientRect();
      return { left, right, width };
    });
    expect(text.width).toBeGreaterThan(0);
    expect(text.right).toBeLessThanOrEqual(edge!.x + edge!.width + 0.5);
    expect(text.left).toBeGreaterThan(track!.x + track!.width);
  }
}
