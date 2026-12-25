// The curve of one statement's answers, in a box 1000 wide and 100 tall whose bottom edge is the axis. The steps stand
// evenly between INSET from either edge, leaving room for the curve to come down to the axis beyond the end steps.
export const WIDTH = 1000;
export const HEIGHT = 100;
const INSET = 40;

// Where a share of the scale, 0 at its lowest step and 1 at its highest, stands across the box.
export const across = (share: number) => INSET + share * (WIDTH - 2 * INSET);

const rounded = (value: number) => Math.round(value * 100) / 100;

// The slope at a point, from the widths and slopes of the pieces before and after it: flat at a peak, a trough and
// beside a flat piece, else a weighted harmonic mean (monotone cubic interpolation, Fritsch and Butland). No piece then
// goes below the lower of its two ends or above the higher.
function slope(widthBefore: number, before: number, widthAfter: number, after: number) {
  if (before * after <= 0) return 0;
  const first = 2 * widthAfter + widthBefore;
  const second = widthAfter + 2 * widthBefore;
  return (first + second) / (first / before + second / after);
}

// An SVG path through one point per step, the highest count at the top of the box. The same number of steps always gives
// the same commands, so a browser can move one curve into the next. The path is left open: the fill closes by itself,
// and an outline then doesn't run along the axis.
export function curvePath(counts: number[]): string {
  const highest = Math.max(...counts) || 1;
  const points = [
    { x: 0, y: 0 },
    ...counts.map((count, step) => ({ x: across(step / (counts.length - 1)), y: count / highest })),
    { x: WIDTH, y: 0 },
  ];
  const pieces = points.slice(1).map((end, i) => {
    const width = end.x - points[i].x;
    return { width, slope: (end.y - points[i].y) / width };
  });
  const slopes = points.map((_, i) => {
    const before = pieces[i - 1];
    const after = pieces[i];
    return before && after ? slope(before.width, before.slope, after.width, after.slope) : 0;
  });
  const at = (x: number, y: number) => `${rounded(x)} ${rounded(HEIGHT * (1 - y))}`;
  const curves = pieces.map(({ width }, i) => {
    const start = points[i];
    const end = points[i + 1];
    const third = width / 3;
    return `C ${at(start.x + third, start.y + slopes[i] * third)} ${at(end.x - third, end.y - slopes[i + 1] * third)} ${at(end.x, end.y)}`;
  });
  return `M ${at(0, 0)} ${curves.join(' ')}`;
}
