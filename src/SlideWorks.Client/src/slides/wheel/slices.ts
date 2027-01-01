// The sums of the wheel on a slide (SW-623 C8), with no DOM: sizes are in slide pixels from the wheel's own middle,
// and angles in degrees, clockwise from its right side, where the pointer is.

// The wheel is 920 across.
export const WHEEL_RADIUS = 460;
export const SLICE_RADIUS = 451;
// An entry ends this far out, just inside the rim.
export const TEXT_END = 422;
// The widest an entry is set, and how near the middle it may come, clear of the hub.
const TEXT_ROOM = 330;
const HUB_CLEAR = 75;
// The smallest an entry is shrunk to before it ends in "…": on a wheel with two lines, and on one with more entries.
const TWO_LINE_FLOOR = 24;
const ONE_LINE_FLOOR = 22;
const TWO_LINE_START = 34;

export const TURNS = 6;
export const TURN_MS = 4700;
export const SPIN_MS = 5000;
const TURN_EASING = 'cubic-bezier(.12,.7,.08,1)';

// The width of a text at a font size, in the wheel's own face.
export type Measure = (text: string, size: number) => number;

export type Slice = { index: number; name: string };

// The slide's entries without the wheel's off, in list order. A template's own `wheel` layout may have any slots:
// entries that aren't a list make no slices, and one that isn't text is an empty slice.
export function slicesOf(entries: unknown, off: readonly number[] = []): Slice[] {
  if (!Array.isArray(entries)) return [];
  return entries.flatMap((entry: unknown, index) =>
    off.includes(index) ? [] : [{ index, name: typeof entry === 'string' ? entry : '' }],
  );
}

export const segmentOf = (count: number) => 360 / count;

// Four fills by turn. The last slice stands beside the first, so when it would take the same fill it takes another,
// one that isn't its other neighbour's either.
export function fillOf(i: number, count: number): 0 | 1 | 2 | 3 {
  if (count > 1 && i === count - 1 && i % 4 === 0) return 1;
  return (i % 4) as 0 | 1 | 2 | 3;
}

const point = (degrees: number) => {
  const turn = (degrees * Math.PI) / 180;
  const at = (v: number) => (SLICE_RADIUS * v).toFixed(2);
  return `${at(Math.cos(turn))} ${at(Math.sin(turn))}`;
};

// The outline of slice i, whose middle is at i × 360/count. One slice alone is the whole circle, and has no path.
export function slicePath(i: number, count: number): string {
  const segment = segmentOf(count);
  const middle = i * segment;
  return `M0 0L${point(middle - segment / 2)}A${SLICE_RADIUS} ${SLICE_RADIUS} 0 0 1 ${point(middle + segment / 2)}Z`;
}

export function baseSize(count: number): number {
  if (count <= 8) return 44;
  if (count <= 14) return 38;
  if (count <= 20) return 32;
  if (count <= 30) return 26;
  return 22;
}

// The length an entry has along its slice. Towards the middle a slice narrows, so the text stops where the slice is
// still wide enough for it: a little narrower than one line's size is allowed, as a line's letters are lower than it.
export function roomFor(size: number, lines: 1 | 2, count: number): number {
  const tall = lines === 1 ? 0.85 * size : 2 * size;
  const inner = Math.max(HUB_CLEAR, (tall * count) / (2 * Math.PI));
  return Math.min(TEXT_ROOM, TEXT_END - inner);
}

const graphemes = (text: string) =>
  Array.from(new Intl.Segmenter().segment(text), ({ segment }) => segment);

export const graphemeCount = (text: string) => graphemes(text).length;

const THAI = /\p{Script=Thai}/u;

// Thai stacks marks above and below its letters, so its lines stand further apart.
export const isStacked = (text: string) => THAI.test(text);

// How tall a line's ink is, in sizes of its type: from a capital to a tail, or a Thai mark to a vowel under.
const INK = 1;
const STACKED_INK = 1.4;

// The room of a line on a wheel with more than 14 entries whose ink stays between the dividers at its inner end.
export function clearRoom(name: string, size: number, count: number): number {
  const tall = (isStacked(name) ? STACKED_INK : INK) * size;
  return Math.min(roomFor(size, 1, count), TEXT_END - (tall * count) / (2 * Math.PI));
}

// Every place a text may be broken over two lines: at a space, and between two Thai words, which have none.
export function breaksOf(text: string): [string, string][] {
  const parts = Array.from(new Intl.Segmenter('th', { granularity: 'word' }).segment(text));
  return parts.flatMap((part, i): [string, string][] => {
    const before = parts[i - 1];
    if (!before) return [];
    const thai = THAI.test(before.segment) && THAI.test(part.segment);
    const space = /^\s+$/.test(before.segment);
    if (!thai && !space) return [];
    const first = text.slice(0, part.index).trim();
    const second = text.slice(part.index).trim();
    return first && second ? [[first, second]] : [];
  });
}

// The words a line may not be broken inside.
export function wordsOf(text: string): string[] {
  const breaks = breaksOf(text);
  const words: string[] = [];
  let rest = text.trim();
  for (const [, second] of breaks) {
    if (!rest.endsWith(second) || second === rest) continue;
    words.push(rest.slice(0, rest.length - second.length).trim());
    rest = second;
  }
  return [...words, rest];
}

// The line cut to its room, with "…" where something is left out. It is cut between letters as they are seen, so a
// Thai vowel or an emoji is never split.
export function cutTo(line: string, size: number, room: number, measure: Measure): string {
  if (measure(line, size) <= room) return line;
  const letters = graphemes(line);
  while (letters.length > 1 && measure(`${letters.join('').trimEnd()}…`, size) > room) {
    letters.pop();
  }
  return `${letters.join('').trimEnd()}…`;
}

export type EntryText = { size: number; lines: string[] };

// Above 14 entries an entry is one line, shrunk if it must be. One that is still too long is cut a little short of the
// room a whole one has, where its first letter would sit on the divider. Thai needs that room even when whole.
function oneLine(name: string, count: number, measure: Measure): EntryText {
  for (let size = baseSize(count); size >= ONE_LINE_FLOOR; size -= 2) {
    const room = isStacked(name) ? clearRoom(name, size, count) : roomFor(size, 1, count);
    if (measure(name, size) <= room) return { size, lines: [name] };
  }
  const size = ONE_LINE_FLOOR;
  return { size, lines: [cutTo(name, size, clearRoom(name, size, count), measure)] };
}

// How an entry is set along its slice. Up to 14 entries a long one takes two lines, smaller if it must, and ends in
// "…" if it still doesn't fit.
export function entryText(name: string, count: number, measure: Measure): EntryText {
  if (count > 14) return oneLine(name, count, measure);
  const base = baseSize(count);
  if (measure(name, base) <= roomFor(base, 1, count)) return { size: base, lines: [name] };

  const breaks = breaksOf(name);
  // The break whose longer line is the shortest.
  const longest = (pair: [string, string], size: number) =>
    Math.max(measure(pair[0], size), measure(pair[1], size));
  const best = (size: number) => [...breaks].sort((a, b) => longest(a, size) - longest(b, size))[0];

  let size = Math.min(base, TWO_LINE_START);
  for (; size > TWO_LINE_FLOOR; size -= 2) {
    const pair = best(size);
    if (pair && longest(pair, size) <= roomFor(size, 2, count)) return { size, lines: pair };
    if (!pair && measure(name, size) <= roomFor(size, 1, count)) return { size, lines: [name] };
  }
  const pair = best(size);
  const lines = pair ?? [name];
  const room = roomFor(size, pair ? 2 : 1, count);
  return { size, lines: lines.map((line) => cutTo(line, size, room, measure)) };
}

// The angle the wheel stands at with this slice level with the pointer.
export const restAngle = (position: number, count: number) =>
  position === 0 ? 0 : -position * segmentOf(count);

// The turn of one spin: six turns and on from where the wheel stands to the picked slice, stopping land of a slice off
// its middle, then to the middle. It turns the way the design does, against the clock.
export function turnFrames(
  from: number,
  position: number,
  count: number,
  land: number,
): Keyframe[] {
  const target = restAngle(position, count);
  const onward = (((from - target) % 360) + 360) % 360;
  const end = from - onward - 360 * TURNS;
  const rotate = (degrees: number) => `rotate(${degrees}deg)`;
  return [
    { offset: 0, transform: rotate(from), easing: TURN_EASING },
    {
      offset: TURN_MS / SPIN_MS,
      transform: rotate(end + land * segmentOf(count)),
      easing: 'ease-in-out',
    },
    { offset: 1, transform: rotate(end) },
  ];
}

// The result's size: 136 px, 72 above 14 letters, and smaller where the longest word is wider than its column.
export function resultSize(name: string, width: number, measure: Measure): number {
  const base = graphemeCount(name) > 14 ? 72 : 136;
  const widest = Math.max(...wordsOf(name).map((word) => measure(word, base)));
  return widest <= width ? base : Math.max(36, Math.floor((base * width) / widest));
}
