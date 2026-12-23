// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { kind } from './browser';
import { DOTS_WIDTH, layoutBrowser, MIN_FRAME, NOTES_WIDTH } from './browser/layout';
import { linesOf } from './screens/words';
import { sampleOf } from './screens/guide.helpers';

const valid = { image: 'shot.png', alt: 'A page' };
const note = { x: 10, y: 20, text: 'Look here' };

function check(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}

describe('browser kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const file = sampleOf('browser');
    expect(file.kind).toBe('browser');
    expect(check(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    const full = { ...valid, address: 'harbour.example', notes: [note] };
    expect(check(full)).toEqual({ result: full, errors: [] });
  });

  it('check_WhenEveryLimitIsReached_ShouldAcceptIt', () => {
    const edge = { x: 100, y: 0, text: 'n'.repeat(60) };
    const { errors } = check({
      image: 'shot.jpeg',
      alt: 'a'.repeat(160),
      address: 'u'.repeat(60),
      notes: [edge, edge, edge, edge, { x: 0, y: 100, text: 'n' }],
    });
    expect(errors).toEqual([]);
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOneAtItsPath', () => {
    const { result, errors } = check({
      image: 'folder/shot.png',
      alt: 'a'.repeat(161),
      address: 'u'.repeat(61),
      notes: [{ x: 101, y: -1, text: 'n'.repeat(61) }],
    });
    expect(result).toBeUndefined();
    expect(errors).toEqual([
      'data.image: expected an image file name (png, jpg, jpeg or webp, no folder)',
      'data.alt: at most 160 characters (got 161)',
      'data.address: at most 60 characters (got 61)',
      'data.notes[0].x: at most 100',
      'data.notes[0].y: at least 0',
      'data.notes[0].text: at most 60 characters (got 61)',
    ]);
  });

  it('check_WhenThereAreNoNotesOrSixOfThem_ShouldRefuseTheList', () => {
    expect(check({ ...valid, notes: [] }).errors).toEqual(['data.notes: at least 1 item']);
    expect(check({ ...valid, notes: Array(6).fill(note) }).errors).toEqual([
      'data.notes: at most 5 items',
    ]);
  });

  it('check_WhenAKeyIsUnknownOrMissing_ShouldNameIt', () => {
    expect(check({ ...valid, zoom: 2 }).errors).toEqual(['data.zoom: unknown field']);
    expect(check({ image: 'shot.png' }).errors).toEqual(['data.alt: required']);
    expect(check({ ...valid, notes: [{ ...note, size: 1 }] }).errors).toEqual([
      'data.notes[0].size: unknown field',
    ]);
  });
});

describe('layoutBrowser', () => {
  const natural = { width: 1600, height: 1000 };

  it('layoutBrowser_WhenTheSlotIsWide_ShouldPutTheNotesBesideTheWindow', () => {
    const layout = layoutBrowser({ width: 1680, height: 580, natural, notes: ['a', 'b'] });
    expect(layout.sideBySide).toBe(true);
    expect(layout.frame.height).toBeLessThanOrEqual(580 - 48);
  });

  it('layoutBrowser_WhenTheSlotIsNarrow_ShouldPutTheNotesUnderTheWindow', () => {
    const layout = layoutBrowser({ width: 936, height: 580, natural, notes: ['a', 'b'] });
    expect(layout.sideBySide).toBe(false);
    expect(layout.frame.height + layout.notesHeight).toBeLessThan(580 - 48);
  });

  it('layoutBrowser_WhenTheScreenshotIsSmall_ShouldNotDrawItPastHalfItsPixels', () => {
    const layout = layoutBrowser({
      width: 1680,
      height: 580,
      natural: { width: 400, height: 300 },
      notes: [],
    });
    expect(layout.frame.image).toEqual({ width: 200, height: 150 });
  });

  it('layoutBrowser_WhenTheScreenshotIsVeryTall_ShouldKeepItsShapeAndAWideEnoughWindow', () => {
    const layout = layoutBrowser({
      width: 1680,
      height: 580,
      natural: { width: 800, height: 8000 },
      address: 'harbour.example/stays',
      notes: ['a'],
    });
    const { image, width } = layout.frame;
    expect(image.width / image.height).toBeCloseTo(0.1, 1);
    expect(width).toBe(MIN_FRAME);
  });

  it('layoutBrowser_WhenTheScreenshotIsVeryWide_ShouldKeepItsShape', () => {
    const layout = layoutBrowser({
      width: 820,
      height: 620,
      natural: { width: 8000, height: 800 },
      notes: ['a'],
    });
    const { image } = layout.frame;
    expect(image.width / image.height).toBeCloseTo(10, 0);
    expect(image.width).toBeLessThanOrEqual(820 - 48 - 2);
  });

  it('layoutBrowser_WhenTheAddressIsLongInANarrowWindow_ShouldGrowTheBarForTheSecondLine', () => {
    const narrow = { width: 800, height: 4000 };
    const short = layoutBrowser({
      width: 1680,
      height: 580,
      natural: narrow,
      address: 'a.example',
      notes: [],
    });
    const long = layoutBrowser({
      width: 1680,
      height: 580,
      natural: narrow,
      address: 'harbour.example/stays/lisbon/alfama/river-view-loft/reviews?sort=recent',
      notes: [],
    });
    expect(long.frame.bar).toBeGreaterThan(short.frame.bar);
  });

  it('layoutBrowser_WhenTheNotesAreShort_ShouldReserveOnlyWhatTheLongestNeeds', () => {
    const layout = layoutBrowser({ width: 1680, height: 580, natural, notes: ['Total', 'Price'] });
    expect(layout.notesWidth).toBeLessThan(NOTES_WIDTH / 2);
    const long = layoutBrowser({ width: 1680, height: 580, natural, notes: ['x'.repeat(60)] });
    expect(long.notesWidth).toBe(NOTES_WIDTH);
    expect(layout.frame.width).toBeGreaterThanOrEqual(long.frame.width);
  });

  it('layoutBrowser_WhenNotesAreUnderTheWindow_ShouldReserveTheirOwnWidth', () => {
    const layout = layoutBrowser({ width: 820, height: 620, natural, notes: ['Total', 'Price'] });
    expect(layout.sideBySide).toBe(false);
    expect(layout.notesWidth).toBeLessThan(200);
  });

  it('layoutBrowser_WhenFiveLongNotesAreUnderTheWindowInTheColumn_ShouldLeaveItAtLeast240PxOfScreenshot', () => {
    const layout = layoutBrowser({
      width: 820,
      height: 620,
      natural,
      address: 'h'.repeat(60),
      notes: Array(5).fill('n'.repeat(60)),
    });
    expect(layout.frame.image.height).toBeGreaterThanOrEqual(240);
    expect(layout.frame.height + layout.notesHeight).toBeGreaterThan(620 - 48);
  });

  it('layoutBrowser_WhenTheBarIsLaidOut_ShouldKeepTheThirdDotAtLeast16PxFromTheAddress', () => {
    // The three dots are 14 px wide with 8 px between them: 58 px.
    expect(DOTS_WIDTH - (3 * 14 + 2 * 8)).toBeGreaterThanOrEqual(16);
  });
});

describe('linesOf', () => {
  it('linesOf_WhenTheTextIsWideCapitals_ShouldCountThemAsAWholeEm', () => {
    // 60 letters of 20 px in a 560 px line: 28 to a line.
    expect(linesOf('W'.repeat(60), 20, 560)).toBe(3);
    expect(linesOf('M'.repeat(60), 20, 560)).toBe(3);
    expect(linesOf('n'.repeat(60), 20, 560)).toBe(2);
    expect(linesOf('n'.repeat(45), 20, 560)).toBe(1);
    expect(linesOf('@%wm'.repeat(15), 20, 560)).toBe(3);
  });

  it('linesOf_WhenTheTextIsEmoji_ShouldCountThemAsAWholeEm', () => {
    expect(linesOf('🚗'.repeat(30), 20, 400)).toBe(2);
    expect(linesOf('🚗'.repeat(20), 20, 400)).toBe(1);
  });
});
