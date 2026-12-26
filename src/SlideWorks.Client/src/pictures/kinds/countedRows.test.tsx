// @vitest-environment node
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DrawTokens } from '../../drawings/tokens';
import { CountedRowNames, placeCountedRows, type CountedRow } from './countedRows';

// Without a canvas textWidth estimates: 0.6 em a character, 1.2 em a wide one.
const room = (rowHeight: number, maxWidth = 400) => ({ rowHeight, maxWidth, family: 'Inter' });
const row = (label: string, n = 12, highlight?: boolean): CountedRow => ({ label, n, highlight });
const tokens = {
  ink: '#111111',
  muted: '#222222',
  accent: '#333333',
  fontBody: 'Inter',
} as DrawTokens;
const WIDE_NAME = 'W'.repeat(28);

describe('placeCountedRows', () => {
  it('check_WhenTheRowIs70High_ShouldPutTheCountUnderTheName', () => {
    expect(placeCountedRows([row('Search', 4210)], 'builds', room(70))).toEqual({
      beside: false,
      width: expect.any(Number) as number,
      labelSize: 28,
      countSize: 22,
      lines: [['Search']],
      counts: ['4,210 builds'],
    });
  });

  it('check_WhenTheRowIs69High_ShouldPutTheCountBesideTheName', () => {
    const layout = placeCountedRows([row('Search', 4210)], 'builds', room(69))!;
    expect(layout).toMatchObject({ beside: true, labelSize: 26, counts: ['4,210'] });
    const under = placeCountedRows([row('Search', 4210)], 'builds', room(70))!;
    expect(layout.width).toBeGreaterThan(under.width);
  });

  it('check_WhenATallRowCannotHoldTheCountUnderTheName_ShouldPutItBeside', () => {
    const layout = placeCountedRows(
      [row('Accommodation listings (new)', 5120)],
      'builds',
      room(74, 300),
    );
    expect(layout).toMatchObject({
      beside: true,
      labelSize: 24,
      lines: [['Accommodation', 'listings (new)']],
    });
  });

  it.each([
    [['Accommodation listings (new)'], 300],
    [['Accommodation listings'], 260],
    [['Customer support tools', 'Web'], 320],
    [['モバイルアプリ開発チームの検索', 'Search'], 240],
    [[WIDE_NAME], 336],
  ])(
    'check_WhenARowHeightPlacesTheNames_ShouldPlaceThemAtEveryLargerHeight %s',
    (labels, width) => {
      const rows = labels.map((label) => row(label, 5120));
      const placed = Array.from(
        { length: 111 },
        (_, i) => placeCountedRows(rows, 'builds', room(30 + i, width)) !== undefined,
      );
      const first = placed.indexOf(true);
      expect(first).toBeGreaterThanOrEqual(0);
      expect(placed.slice(first)).not.toContain(false);
    },
  );

  it('check_WhenEightRows_ShouldPlaceEveryOneInOrder', () => {
    const rows = Array.from({ length: 8 }, (_, i) => row(`Team ${i}`, i + 1));
    const layout = placeCountedRows(rows, 'people', room(56))!;
    expect(layout.lines).toEqual(rows.map((r) => [r.label]));
    expect(layout.counts).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
  });

  it('check_WhenANameIsLongAndTheRowIsTall_ShouldWrapItBeforeSteppingDown', () => {
    const layout = placeCountedRows(
      [row('Accommodation listings service')],
      'builds',
      room(112, 300),
    )!;
    expect(layout.labelSize).toBe(28);
    expect(layout.lines).toEqual([['Accommodation', 'listings service']]);
  });

  it('check_WhenTheRowCannotTakeASecondLine_ShouldStepTheTypeDown', () => {
    const layout = placeCountedRows([row('Customer support tools')], 'builds', room(70, 320))!;
    expect(layout.labelSize).toBe(24);
    expect(layout.lines).toEqual([['Customer support tools']]);
  });

  it('check_WhenANameFitsAt20Px_ShouldPlaceItAt20', () => {
    // 28 wide letters at 20 px are 336 by the estimate.
    const layout = placeCountedRows([row(WIDE_NAME)], 'builds', room(70, 336))!;
    expect(layout).toMatchObject({ labelSize: 20, countSize: 20, lines: [[WIDE_NAME]] });
  });

  it('check_WhenANameCannotFitAt20Px_ShouldRefuse', () => {
    expect(placeCountedRows([row(WIDE_NAME)], 'builds', room(70, 335))).toBeUndefined();
  });

  it('check_WhenTheRowIsLowerThanOneLineAt20Px_ShouldRefuse', () => {
    expect(placeCountedRows([row('Web')], 'builds', room(34))?.labelSize).toBe(20);
    expect(placeCountedRows([row('Web')], 'builds', room(33))).toBeUndefined();
  });

  it.each(['ทีมพัฒนาแอปพลิเคชันมือถือ', 'モバイルアプリ開発チームの検索'])(
    'check_WhenANameHasNoSpaces_ShouldWrapItBetweenWords %s',
    (label) => {
      const layout = placeCountedRows([row(label)], 'builds', room(112, 240))!;
      expect(layout.lines[0]!.length).toBeGreaterThan(1);
      expect(layout.lines[0]!.join('')).toBe(label);
    },
  );

  it('check_WhenCountsAreOneAndOverABillion_ShouldGroupThem', () => {
    const rows = [row('Web', 1), row('Search', 1_234_567_890)];
    expect(placeCountedRows(rows, 'builds', room(80))!.counts).toEqual([
      '1 builds',
      '1,234,567,890 builds',
    ]);
    const beside = placeCountedRows(rows, 'builds', room(60))!;
    expect(beside.counts).toEqual(['1', '1,234,567,890']);
    // The column of counts is as wide as its widest: 13 characters of 22 px, after the names and a gap.
    expect(beside.width).toBeGreaterThan(13 * 0.6 * 22);
  });
});

const drawn = (rows: CountedRow[], of: string, rowHeight: number) => {
  const layout = placeCountedRows(rows, of, room(rowHeight))!;
  const svg = renderToStaticMarkup(
    <CountedRowNames
      rows={rows}
      of={of}
      layout={layout}
      tokens={tokens}
      left={24}
      centres={rows.map((_, i) => 100 + i * rowHeight)}
      headerY={40}
    />,
  );
  const texts = [...svg.matchAll(/<text ([^>]*)>(.*?)<\/text>/g)].map(([, attributes, inner]) => ({
    attributes: attributes!,
    words: inner!.replace(/<[^>]+>/g, ''),
  }));
  return { layout, svg, texts };
};

describe('CountedRowNames', () => {
  const rows = [row('Search', 4210), row('Mobile app', 1920, true)];

  it('check_WhenUnder_ShouldDrawEachNameAndCountOnceAndNoHeading', () => {
    const { texts, svg } = drawn(rows, 'builds', 80);
    expect(texts.map((t) => t.words)).toEqual([
      'Search',
      '4,210 builds',
      'Mobile app',
      '1,920 builds',
    ]);
    expect(svg).not.toContain('data-counted-heading');
  });

  it('check_WhenUnder_ShouldCentreTheNameAndCountOnTheRow', () => {
    const { svg } = drawn([row('Search', 4210)], 'builds', 80);
    // Lines of 33.6 and 26.4 px around the centre 100.
    const ys = [...svg.matchAll(/ y="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(ys).toHaveLength(2);
    expect(ys[0]).toBeCloseTo(86.8, 5);
    expect(ys[1]).toBeCloseTo(116.8, 5);
  });

  it('check_WhenARowIsHighlighted_ShouldDrawItsNameInTheAccent', () => {
    const { texts } = drawn(rows, 'builds', 80);
    expect(texts[0]!.attributes).toContain('font-weight="600" fill="#111111"');
    expect(texts[2]!.attributes).toContain('font-weight="700" fill="#333333"');
    expect(texts[1]!.attributes).toContain('fill="#222222"');
  });

  it.each([
    ['builds', 'Builds'],
    ['équipes', 'Équipes'],
  ])('check_WhenBeside_ShouldHeadTheCountsWith %s', (of, heading) => {
    const { texts, svg, layout } = drawn(rows, of, 60);
    expect(texts.map((t) => t.words)).toEqual([heading, 'Search', '4,210', 'Mobile app', '1,920']);
    // Heading and counts end at the column's right edge, each count on its row's centre.
    expect(svg.split(`x="${24 + layout.width}"`)).toHaveLength(4);
    expect(texts[2]!.attributes).toContain('y="100"');
    expect(texts[4]!.attributes).toContain('y="160"');
  });
});
