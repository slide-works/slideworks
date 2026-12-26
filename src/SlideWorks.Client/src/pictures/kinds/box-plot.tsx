import { useRef } from 'react';
import { useDrawTokens } from '../../drawings/tokens';
import type { Checker } from '../check';
import type { DrawProps, PictureKind } from '../types';
import { afterRead } from './afterRead';
import { layoutBoxPlot, textsOf } from './box-plot/layout';
import { Plot } from './box-plot/Plot';
import { VISUALLY_HIDDEN } from './changeShared';
import { PictureWait, usePictureFonts } from './pictureFonts';

export type BoxPlotData = {
  unit?: string;
  // What is counted, in the plural.
  of: string;
  rows: {
    label: string;
    n: number;
    p5: number;
    p25: number;
    p50: number;
    p75: number;
    p95: number;
    highlight?: boolean;
  }[];
  compare?: { name: string; value: number };
};

type Row = BoxPlotData['rows'][number];

const PERCENTILES = ['p5', 'p25', 'p50', 'p75', 'p95'] as const;
const LIMIT = 1e12;

// Names the first pair that falls. Equal neighbours are fine.
function checkOrder(row: Row, path: string, c: Checker) {
  const at = PERCENTILES.findIndex((p, i) => i > 0 && row[p] < row[PERCENTILES[i - 1]!]);
  if (at < 0) return;
  const low = PERCENTILES[at - 1]!;
  const high = PERCENTILES[at]!;
  c.fail(
    path,
    `p5, p25, p50, p75 and p95 must not fall (${low} is ${row[low]}, ${high} is ${row[high]})`,
  );
}

const REFUSED =
  "The box plot doesn't fit this slot: shorten the row names, the unit or the name of what is counted, use fewer rows, or put it in a wider slot.";

function Draw({ data, width, height, tone }: DrawProps<BoxPlotData>) {
  const ref = useRef<HTMLElement>(null);
  const t = useDrawTokens(ref, tone);
  const fonts = usePictureFonts(t, textsOf(data), [400, 600, 700]);
  const ready = t !== undefined && fonts.state === 'ready';
  const layout = ready ? layoutBoxPlot(data, width, height, t.fontBody) : undefined;
  return (
    <figure
      ref={ref}
      className="m-0"
      style={{ position: 'relative', width, height, fontFamily: 'var(--sw-font-body)' }}
      data-drawing={ready && !layout ? 'failed' : undefined}
      data-drawing-error={ready && !layout ? REFUSED : undefined}
    >
      {!ready && <PictureWait state={fonts} width={width} height={height} />}
      {ready && layout && (
        <>
          <Plot data={data} layout={layout} width={width} height={height} t={t} />
          <figcaption style={VISUALLY_HIDDEN}>{layout.spoken.join(' ')}</figcaption>
        </>
      )}
    </figure>
  );
}

export const kind: PictureKind<BoxPlotData> = {
  name: 'box-plot',
  check(data, c) {
    let highlighted = 0;
    const value = c.number(-LIMIT, LIMIT);
    const row = c.object({
      label: c.text(28),
      n: c.whole(1, Number.MAX_SAFE_INTEGER),
      p5: value,
      p25: value,
      p50: value,
      p75: value,
      p95: value,
      highlight: c.optional(c.bool),
    });
    const rule = c.object({
      unit: c.optional(c.text(8)),
      of: c.text(16),
      rows: c.list(
        1,
        8,
        afterRead(row, (read, path) => {
          checkOrder(read, path, c);
          if (read.highlight === true) highlighted++;
        }),
      ),
      compare: c.optional(c.object({ name: c.text(16), value })),
    });
    const read = c.run(rule, data);

    if (highlighted > 1) c.fail('data.rows', 'at most one row can be highlighted');
    return read !== undefined && c.ok() ? read : undefined;
  },
  Draw,
};
