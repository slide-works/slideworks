import pairs from '@contracts/contrast-pairs.json';
import { describe, expect, it } from 'vitest';
import {
  baseSize,
  breaksOf,
  clearRoom,
  cutTo,
  entryText,
  fillOf,
  graphemeCount,
  restAngle,
  resultSize,
  roomFor,
  slicePath,
  slicesOf,
  turnFrames,
  wordsOf,
  type Measure,
} from './slices';

type Fs = { readFileSync(path: URL, encoding: 'utf8'): string };
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');
// Vite would make an asset of a URL written out in one piece.
const here = import.meta.url;
const css = fs.readFileSync(new URL('Wheel.module.css', here), 'utf8');

// Every letter as wide as 0.6 of the size.
const measure: Measure = (text, size) => graphemeCount(text) * size * 0.6;

const fills = (count: number) => Array.from({ length: count }, (_, i) => fillOf(i, count));

describe('slices', () => {
  it.each([2, 12, 13, 14, 15, 50])('gives no two neighbours of %i the same fill', (count) => {
    const all = fills(count);
    const same = all.filter((fill, i) => fill === all[(i + 1) % count]);
    expect(all).toHaveLength(count);
    expect(same).toEqual([]);
  });

  it('takes the four fills by turn, and another for a last slice that would repeat the first', () => {
    expect(fills(13)).toEqual([0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 1]);
    for (let count = 2; count <= 50; count++) {
      expect(fillOf(count - 1, count), `${count}`).not.toBe(fillOf(0, count));
      expect(fillOf(count - 1, count), `${count}`).not.toBe(fillOf(count - 2, count));
    }
  });

  it('keeps the entries that are on, in list order, by their place in the list', () => {
    expect(slicesOf(['Sam', 'Alex', 'Mira'], [1])).toEqual([
      { index: 0, name: 'Sam' },
      { index: 2, name: 'Mira' },
    ]);
    expect(slicesOf(['Sam', 7])).toEqual([
      { index: 0, name: 'Sam' },
      { index: 1, name: '' },
    ]);
    expect(slicesOf('Plan, build')).toEqual([]);
    expect(slicesOf(undefined)).toEqual([]);
  });

  it('centres slice 0 on the pointer, at the right', () => {
    // A quarter: from 45 degrees above the right side to 45 below it.
    expect(slicePath(0, 4)).toBe('M0 0L318.91 -318.91A451 451 0 0 1 318.91 318.91Z');
  });

  it.each([
    [8, 44],
    [9, 38],
    [14, 38],
    [15, 32],
    [20, 32],
    [21, 26],
    [30, 26],
    [31, 22],
    [50, 22],
  ])('sets %i entries at %i px', (count, size) => {
    expect(baseSize(count)).toBe(size);
  });

  it('gives a narrow slice less room, and two lines less than one', () => {
    expect(roomFor(44, 1, 2)).toBe(330);
    expect(roomFor(22, 1, 50)).toBeLessThan(330);
    expect(roomFor(34, 2, 14)).toBeLessThan(roomFor(34, 1, 14));
  });

  it('breaks at a space and between Thai words, never inside a word', () => {
    expect(breaksOf('agent’s pull request?')).toEqual([
      ['agent’s', 'pull request?'],
      ['agent’s pull', 'request?'],
    ]);
    expect(breaksOf('Kittipong')).toEqual([]);
    const thai = 'ใครจะเริ่มก่อน';
    expect(breaksOf(thai).length).toBeGreaterThan(0);
    for (const [first, second] of breaksOf(thai)) expect(first + second).toBe(thai);
    expect(wordsOf('Slow builds')).toEqual(['Slow', 'builds']);
    expect(wordsOf(thai).join('')).toBe(thai);
  });

  it('sets a long entry on two lines up to 14 entries', () => {
    const text = entryText('Who approves an agent’s pull request?', 6, measure);
    expect(text.lines).toHaveLength(2);
    expect(text.lines.join(' ')).toBe('Who approves an agent’s pull request?');
  });

  it.each([
    ['above 14 entries', 'Who approves an agent’s pull request?', 15],
    ['with no space to break at', 'W'.repeat(40), 6],
    ['too long even for two lines', 'Averylongfirstword andanequallylongsecondword', 14],
  ])('ends an entry %s in an ellipsis that fits', (_case, name, count) => {
    const { size, lines } = entryText(name, count, measure);
    expect(lines.some((line) => line.endsWith('…'))).toBe(true);
    for (const line of lines) {
      expect(measure(line, size)).toBeLessThanOrEqual(roomFor(size, 1, count));
    }
  });

  it('shrinks a long entry above 14 entries, to 22 px at the least, before it cuts it', () => {
    const name = 'Alexandra Papadopoulos';
    // At 30 entries the base is 26 px, where 22 letters of 0.6 of the size are 343 wide, and 317 at 24 px.
    const text = entryText(`${name}!!`, 30, measure);
    expect(text).toEqual({ size: 22, lines: [`${name}!!`] });
    expect(entryText(name, 30, measure)).toEqual({ size: 24, lines: [name] });

    const cut = entryText('W'.repeat(40), 30, measure);
    expect(cut.size).toBe(22);
    expect(cut.lines[0]).toMatch(/…$/);
  });

  it.each([
    ['capitals', 'W'.repeat(40), 1],
    ['Thai', 'ผู้รู้'.repeat(12), 1.4],
  ])('cuts long %s at 50 entries where they stay between the dividers', (_case, name, ink) => {
    const {
      size,
      lines: [line],
    } = entryText(name, 50, measure);
    expect(line).toMatch(/…$/);
    // The slice at the inner end of the line is as wide as the ink is tall.
    const inner = 422 - measure(line!, size);
    expect((2 * Math.PI * inner) / 50).toBeGreaterThanOrEqual(ink * size);
  });

  it('keeps a whole entry the room it has at 50, and gives Thai less', () => {
    expect(clearRoom('Sam', 22, 50)).toBeLessThan(roomFor(22, 1, 50));
    expect(clearRoom('น้ำผึ้ง', 22, 50)).toBeLessThan(clearRoom('Sam', 22, 50));
    // 20 letters are 264 wide: over the 247 a cut one keeps, inside the 273 a whole one may have.
    expect(entryText('W'.repeat(20), 50, measure).lines).toEqual(['W'.repeat(20)]);
  });

  it('writes no entry on a fill the palette check doesn’t hold it to', () => {
    const token = (fill: number, shape: string) => {
      const rule = new RegExp(
        `\\.slices \\[data-fill='${fill}'\\] ${shape} \\{\\s*fill: var\\(--sw-([a-z0-9-]+)\\);`,
      );
      const found = rule.exec(css)?.[1];
      expect(found, `${fill} ${shape}`).toBeDefined();
      return found!;
    };
    const checked = pairs
      .filter((pair) => pair.needed >= 4.5 && !('over' in pair))
      .map((pair) => [pair.fore, pair.back].sort().join(' on '));
    for (const fill of [0, 1, 2, 3]) {
      const drawn = [token(fill, ':is\\(path, circle\\)'), token(fill, 'text')].sort().join(' on ');
      expect(checked, `fill ${fill}`).toContain(drawn);
    }
  });

  it('cuts between letters as they are seen', () => {
    const family = '👩‍👩‍👧';
    expect(cutTo(family.repeat(5), 10, 20, measure)).toBe(`${family}${family}…`);
    expect(cutTo('Sam', 10, 100, measure)).toBe('Sam');
  });

  it.each([
    [0, 3],
    [2, 3],
    [7, 12],
    [49, 50],
  ])('turns six times and on to slice %i of %i', (position, count) => {
    const from = -130;
    const frames = turnFrames(from, position, count, 0.3);
    const degrees = frames.map((frame) =>
      Number(/rotate\((.*)deg\)/.exec(String(frame.transform))![1]),
    );
    const end = degrees[2]!;
    expect(degrees[0]).toBe(from);
    // The same place as resting on the slice, a whole number of turns away.
    expect((end - restAngle(position, count)) % 360).toBeCloseTo(0, 6);
    expect(from - end).toBeGreaterThanOrEqual(6 * 360);
    expect(from - end).toBeLessThan(7 * 360);
    expect(degrees[1]! - end).toBeCloseTo((0.3 * 360) / count, 6);
    expect(frames[1]!.offset).toBe(0.94);
  });

  it('writes the pick at 136 px, at 72 above 14 letters, and smaller for a wide word', () => {
    expect(resultSize('Noor', 720, measure)).toBe(136);
    expect(resultSize('Alexandra Papadopoulos', 720, measure)).toBe(72);
    const wide = resultSize('W'.repeat(40), 720, measure);
    expect(wide).toBeLessThan(72);
    expect(wide).toBeGreaterThanOrEqual(36);
  });
});
