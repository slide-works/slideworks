import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { Bars, type BarRow } from './Bars';
import { RESULTS_TEST_IDS as IDS } from './testIds';

const one: BarRow[] = [
  { key: 'a', label: 'Waiting for review', value: <b>37%</b>, share: 0.37 },
  { key: 'b', label: 'ต้องรอคนตรวจโค้ดนานเกินไป', value: <b>29%</b>, share: 0.29 },
  { key: 'c', label: 'اطلب المراجعة في وقت أبكر', value: <b>0%</b>, share: 0 },
  { key: 'd', label: 'x'.repeat(60), value: <b>100%</b>, share: 1 },
];
const two: BarRow[] = one.map((row, i) => ({
  ...row,
  other: { text: `2026-12-10 10:30 UTC+07: ${i * 25}%`, share: i * 0.25 },
}));

for (const [name, rows] of [
  ['one', one],
  ['two', two],
] as const) {
  for (const width of [720, 360]) {
    test(`screenshot: Bars ${name} at ${width}`, async ({ mount, page }) => {
      await page.setViewportSize({ width, height: 600 });

      const bars = await mount(
        <div className="bg-panel p-4">
          <Bars rows={rows} />
        </div>,
      );

      await expect(bars).toHaveScreenshot(`bars-${name}-${width}.png`);
    });
  }
}

test('fits 320 px with a label of 60 characters and no spaces', async ({ mount, page }) => {
  await page.setViewportSize({ width: 320, height: 600 });

  await mount(
    <div className="bg-panel p-4">
      <Bars rows={two} />
    </div>,
  );

  await expect(page.getByTestId(IDS.bar)).toHaveCount(4);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
  const label = await page.getByTestId(IDS.barLabel).last().boundingBox();
  const fill = await page.getByTestId(IDS.barFill).last().boundingBox();
  expect(fill!.y).toBeGreaterThanOrEqual(label!.y + label!.height);
});

// The words that a line break falls inside.
const brokenWords = (page: Page) =>
  page.getByTestId(IDS.barLabel).evaluateAll((labels) =>
    labels.flatMap((label) => {
      const text = label.firstChild as Text;
      return [...text.data.matchAll(/\S+/g)]
        .filter((word) => {
          const range = document.createRange();
          range.setStart(text, word.index);
          range.setEnd(text, word.index + word[0].length);
          return new Set([...range.getClientRects()].map((rect) => Math.round(rect.y))).size > 1;
        })
        .map((word) => word[0]);
    }),
  );

for (const width of [320, 360]) {
  test(`breaks labels between words at ${width} px with 200% text`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addStyleTag({ content: ':root { font-size: 32px }' });
    const long = 'x'.repeat(60);

    await mount(
      <div className="p-4">
        <div className="panel p-4">
          <Bars
            rows={['Waiting for review', 'Smaller pull requests', long].map((label) => ({
              key: label,
              label,
              value: '37% · 14',
              share: 0.37,
            }))}
          />
        </div>
      </div>,
    );

    // Only the word that is wider than the card breaks.
    await expect.poll(() => brokenWords(page)).toEqual([long]);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
}

test('draws a sliver for 0 and the whole track for 1', async ({ mount, page }) => {
  await mount(
    <div className="w-[600px]">
      <Bars rows={one} />
    </div>,
  );

  const fills = page.getByTestId(IDS.barFill);
  const nothing = await fills.nth(2).boundingBox();
  const all = await fills.nth(3).boundingBox();
  const track = await fills.nth(3).locator('..').boundingBox();
  expect(nothing!.width).toBe(2);
  expect(all!.width).toBeCloseTo(track!.width, 0);
  await expect(page.getByTestId(IDS.barValue).nth(2)).toHaveText('0%');
});

test('draws no bar for a null share, only the text', async ({ mount, page }) => {
  await mount(
    <div className="w-[600px]">
      <Bars
        rows={[
          { key: 'a', label: 'Nobody', value: '–', share: null },
          {
            key: 'b',
            label: 'Only now',
            value: '50%',
            share: 0.5,
            other: { text: 'Then: –', share: null },
          },
          {
            key: 'c',
            label: 'Only then',
            value: '–',
            share: null,
            other: { text: 'Then: 25%', share: 0.25 },
          },
        ]}
      />
    </div>,
  );

  const rows = page.getByTestId(IDS.bar);
  await expect(rows.nth(0).getByTestId(IDS.barFill)).toHaveCount(0);
  await expect(rows.nth(0).getByTestId(IDS.barValue)).toHaveText('–');
  await expect(rows.nth(1).getByTestId(IDS.barFill)).toHaveCount(1);
  await expect(rows.nth(1).getByTestId(IDS.barOtherFill)).toHaveCount(0);
  await expect(rows.nth(1).getByTestId(IDS.barOther)).toHaveText('Then: –');
  await expect(rows.nth(2).getByTestId(IDS.barFill)).toHaveCount(0);
  await expect(rows.nth(2).getByTestId(IDS.barOtherFill)).toHaveCount(1);
});

for (const width of [720, 360]) {
  test(`keeps the second text under its bar with a long label at ${width}`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });

    await mount(
      <div className="bg-panel p-4">
        <Bars rows={[{ ...two[1], label: 'A long label. '.repeat(15).slice(0, 200) }]} />
      </div>,
    );

    const bar = await page.getByTestId(IDS.barOtherFill).boundingBox();
    const text = await page.getByTestId(IDS.barOther).boundingBox();
    expect(text!.y - (bar!.y + bar!.height)).toBeLessThan(8);
    await expect(page.getByTestId(IDS.barOtherFill)).not.toHaveCSS(
      'background-color',
      'rgba(0, 0, 0, 0)',
    );
  });
}
