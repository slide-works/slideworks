import type { ReactNode } from 'react';
import type { DrawTokens } from '../../drawings/tokens';
import { textWidth } from './changeShared';
import { wrapWords } from './wordWrap';

// The named rows of a picture, each with how many it stands for (box plot, confidence interval): the count under the
// name where the row is tall enough for both, otherwise in a column beside the names.

export type CountedRow = { label: string; n: number; highlight?: boolean };
export type CountedRowsLayout = {
  beside: boolean; // the counts are in a column beside the names, not under them
  width: number; // the whole column: names, and counts when beside
  labelSize: number;
  countSize: number;
  lines: string[][]; // each name's lines
  counts: string[]; // `4,210 builds`, or `4,210` when beside
};

// Type sizes (name, count), largest first; neither goes under 20 px.
const UNDER = [
  [28, 22],
  [24, 22],
  [22, 22],
  [22, 20],
  [20, 20],
] as const;
const BESIDE = [[26, 22], ...UNDER.slice(1)] as const;
const UNDER_LEAST_ROW = 70;
const LINE = 1.2;
// The air a row keeps above and below its text, together.
const AIR = 10;
// Between the names and the column of counts.
const GAP = 16;
const NAME_WEIGHT = 600;
const LEAD_WEIGHT = 700;
const COUNT_WEIGHT = 400;
const HEAD_WEIGHT = 600;

const grouped = new Intl.NumberFormat('en');
const weightOf = (row: CountedRow) => (row.highlight === true ? LEAD_WEIGHT : NAME_WEIGHT);

// The heading of the count column: what is counted, its first letter in upper case. Exported because a drawing must give
// usePictureFonts every text it draws, this one too, before it can place anything.
export function headingOf(of: string): string {
  const [first = '', ...rest] = of;
  return first.toLocaleUpperCase('en') + rest.join('');
}

type Room = { rowHeight: number; maxWidth: number; family: string };

// One arrangement at one pair of type sizes, or undefined when a name doesn't fit it.
function placeAt(
  rows: readonly CountedRow[],
  of: string,
  { rowHeight, maxWidth, family }: Room,
  beside: boolean,
  [labelSize, countSize]: readonly [number, number],
): CountedRowsLayout | undefined {
  const counts = rows.map((r) => (beside ? grouped.format(r.n) : `${grouped.format(r.n)} ${of}`));
  const widthOf = (text: string, size: number, weight: number) =>
    textWidth(text, family, size, weight);
  const countW = Math.max(
    0,
    ...counts.map((c) => widthOf(c, countSize, COUNT_WEIGHT)),
    beside ? widthOf(headingOf(of), countSize, HEAD_WEIGHT) : 0,
  );
  const nameRoom = beside ? maxWidth - GAP - countW : maxWidth;
  if (countW > maxWidth || nameRoom <= 0) return undefined;
  const lines: string[][] = [];
  let nameW = 0;
  for (const row of rows) {
    const wrapped = wrapWords(row.label, family, labelSize, weightOf(row), nameRoom);
    if (!('lines' in wrapped)) return undefined;
    const height = wrapped.lines.length * labelSize * LINE + (beside ? 0 : countSize * LINE) + AIR;
    if (height > rowHeight) return undefined;
    lines.push(wrapped.lines);
    nameW = Math.max(nameW, ...wrapped.lines.map((l) => widthOf(l, labelSize, weightOf(row))));
  }
  const width = beside ? nameW + GAP + countW : Math.max(nameW, countW);
  return { beside, width, labelSize, countSize, lines, counts };
}

// Places the names and counts at the largest type at which every name fits its row and `maxWidth`. A row tall enough
// tries the counts under the names first and then beside them, which takes less height, so a taller row never refuses
// what a shorter one holds. A name wraps between words only. Gives undefined when nothing fits, so the caller refuses
// the picture.
export function placeCountedRows(
  rows: readonly CountedRow[],
  of: string,
  room: Room,
): CountedRowsLayout | undefined {
  for (const beside of room.rowHeight < UNDER_LEAST_ROW ? [true] : [false, true])
    for (const sizes of beside ? BESIDE : UNDER) {
      const layout = placeAt(rows, of, room, beside, sizes);
      if (layout) return layout;
    }
  return undefined;
}

export function CountedRowNames({
  rows,
  of,
  layout,
  tokens,
  left,
  centres,
  headerY,
}: {
  rows: readonly CountedRow[];
  of: string;
  layout: CountedRowsLayout;
  tokens: DrawTokens;
  left: number;
  centres: readonly number[]; // the middle of each row
  headerY?: number; // the baseline of the count column's heading, when beside
}): ReactNode {
  const { beside, width, labelSize, countSize, lines, counts } = layout;
  const nameH = labelSize * LINE;
  const countH = countSize * LINE;
  const countX = beside ? left + width : left;
  const anchor = beside ? 'end' : 'start';
  return (
    <g style={{ fontFamily: 'var(--sw-font-body)' }}>
      {beside && headerY !== undefined && (
        <text
          data-counted-heading
          x={countX}
          y={headerY}
          textAnchor="end"
          fontSize={countSize}
          fontWeight={HEAD_WEIGHT}
          fill={tokens.muted}
        >
          {headingOf(of)}
        </text>
      )}
      {rows.map((row, i) => {
        const centre = centres[i]!;
        const names = lines[i]!;
        // Under the name, the two are centred on the row as one block.
        const top = centre - (names.length * nameH + (beside ? 0 : countH)) / 2;
        return (
          <g key={i}>
            <text
              data-counted-name={i}
              textAnchor="start"
              dominantBaseline="central"
              fontSize={labelSize}
              fontWeight={weightOf(row)}
              fill={row.highlight === true ? tokens.accent : tokens.ink}
            >
              {names.map((line, n) => (
                <tspan key={n} x={left} y={top + nameH * (n + 0.5)}>
                  {line}
                </tspan>
              ))}
            </text>
            <text
              data-counted-count={i}
              x={countX}
              y={beside ? centre : top + names.length * nameH + countH / 2}
              textAnchor={anchor}
              dominantBaseline="central"
              fontSize={countSize}
              fontWeight={COUNT_WEIGHT}
              fill={tokens.muted}
            >
              {counts[i]}
            </text>
          </g>
        );
      })}
    </g>
  );
}
