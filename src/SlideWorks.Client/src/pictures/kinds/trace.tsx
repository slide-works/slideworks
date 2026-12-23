import { useMemo, useRef } from 'react';
import { fontOf, useDrawTokens } from '../../drawings/tokens';
import type { DrawProps, PictureKind } from '../types';
import { PictureWait, usePictureFonts } from './pictureFonts';
import { VISUALLY_HIDDEN, meterOf } from './timeShared';
import { coloursOf, type BarColours } from './trace/colours';
import { PILL_SIZE, layoutTrace } from './trace/layout';
import { FLAG_WORD, SPAN_KINDS, type TraceData } from './trace/types';
import { inWords } from './trace/words';

const WEIGHTS = [500, 600];

const hasChildren = (data: TraceData, name: string) => data.spans.some((s) => s.parent === name);

function Draw({ data, width, height, tone: surface }: DrawProps<TraceData>) {
  const ref = useRef<HTMLElement>(null);
  const tokens = useDrawTokens(ref, surface);
  const colours = tokens === undefined ? undefined : coloursOf(tokens);
  const barOf = (i: number): BarColours | undefined => {
    if (colours === undefined) return undefined;
    const s = data.spans[i]!;
    if (s.kind === 'slow' || s.kind === 'error') return colours.bar[s.kind];
    return hasChildren(data, s.name) ? colours.bar.normal : colours.bar.leaf;
  };
  const fonts = usePictureFonts(
    tokens,
    [
      ...data.spans.map((s) => s.name),
      ...(data.compare === undefined ? [] : [data.compare.label]),
      'slow error 0123456789,. ms',
    ],
    WEIGHTS,
  );
  const family = tokens?.fontBody;
  const ready = fonts.state === 'ready' && colours !== undefined && family !== undefined;
  const dataKey = JSON.stringify(data);
  const insideKey = colours === undefined ? '' : data.spans.map((_, i) => barOf(i)!.textReads).join();
  const result = useMemo(
    () => {
      if (!ready) return undefined;
      const drawn = JSON.parse(dataKey) as TraceData;
      const reads = insideKey.split(',');
      return layoutTrace(drawn, meterOf(family), { width, height }, { inside: (i) => reads[i] === 'true' });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, family, dataKey, insideKey, width, height],
  );
  const placed = result !== undefined && 'placed' in result ? result.placed : undefined;
  const error = result !== undefined && 'error' in result ? result.error : undefined;
  const state = result === undefined ? undefined : error === undefined ? 'done' : 'failed';

  return (
    <figure
      ref={ref}
      aria-label={`Trace of ${data.spans.length} ${data.spans.length === 1 ? 'span' : 'spans'}`}
      data-drawing={state}
      data-drawing-error={error}
      className="m-0"
      style={{
        position: 'relative',
        width,
        height,
        ...(tokens === undefined ? {} : fontOf(tokens)),
      }}
    >
      {fonts.state !== 'ready' && <PictureWait state={fonts} width={width} height={height} />}
      {placed !== undefined && colours !== undefined && (
        <div aria-hidden="true">
          {placed.ticks.map((t, i) => (
            <div key={i}>
              <span
                data-tick={i}
                style={{
                  position: 'absolute',
                  left: t.x - 1,
                  top: placed.axis.tickY,
                  width: 2,
                  height: 8,
                  background: colours.tick,
                }}
              />
              <span
                data-tick-label={i}
                style={{
                  position: 'absolute',
                  left: t.x - t.w / 2,
                  top: placed.axis.labelY,
                  width: t.w,
                  fontSize: 20,
                  fontWeight: 500,
                  lineHeight: '24px',
                  whiteSpace: 'nowrap',
                  textAlign: 'center',
                  color: colours.muted,
                }}
              >
                {t.label}
              </span>
            </div>
          ))}
          {placed.rows.map((row) => {
            const compare = row.index === data.spans.length;
            const span = compare ? undefined : data.spans[row.index]!;
            const bar = compare ? undefined : barOf(row.index)!;
            const flag = span?.kind === 'slow' || span?.kind === 'error' ? span.kind : undefined;
            const inside = row.place === 'inside';
            return (
              <div key={row.index} data-row={row.index} data-compare={compare ? '' : undefined}>
                <span
                  data-name=""
                  style={{
                    position: 'absolute',
                    left: row.nameX,
                    top: row.top + (row.height - placed.lineHeight) / 2,
                    fontSize: placed.size,
                    fontWeight: 600,
                    lineHeight: `${placed.lineHeight}px`,
                    whiteSpace: 'nowrap',
                    color: compare ? colours.muted : colours.ink,
                  }}
                >
                  {compare ? data.compare!.label : span!.name}
                </span>
                {flag !== undefined && row.pillX !== undefined && (
                  <span
                    data-flag={flag}
                    style={{
                      position: 'absolute',
                      left: row.pillX,
                      top: row.top + (row.height - 26) / 2,
                      width: row.pillW,
                      height: 26,
                      boxSizing: 'border-box',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: 13,
                      background: colours.pill[flag].back,
                      border: `1.5px solid ${colours.pill[flag].border}`,
                      color: colours.pill[flag].text,
                      fontSize: PILL_SIZE,
                      fontWeight: 600,
                      lineHeight: '24px',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {FLAG_WORD[flag]}
                  </span>
                )}
                <span
                  data-fit="bar"
                  data-bar={row.index}
                  style={{
                    position: 'absolute',
                    left: row.barX,
                    top: row.barY,
                    width: row.barW,
                    height: row.barH,
                    boxSizing: 'border-box',
                    borderRadius: Math.min(8, row.barW / 2, row.barH / 2),
                    background: compare ? 'transparent' : bar!.fill,
                    border: compare ? `2px dashed ${colours.outline}` : undefined,
                  }}
                />
                <span
                  data-length=""
                  style={{
                    position: 'absolute',
                    left: row.textX,
                    top: row.top + (row.height - placed.lineHeight) / 2,
                    width: row.textW,
                    fontSize: placed.size,
                    fontWeight: 600,
                    lineHeight: `${placed.lineHeight}px`,
                    whiteSpace: 'nowrap',
                    color: inside ? bar!.text : colours.muted,
                  }}
                >
                  {row.text}
                </span>
              </div>
            );
          })}
        </div>
      )}
      <figcaption style={VISUALLY_HIDDEN}>{inWords(data)}</figcaption>
    </figure>
  );
}

export const kind: PictureKind<TraceData> = {
  name: 'trace',
  check(data, c) {
    const rule = c.object({
      unit: c.oneOf(['ms', 's'] as const),
      spans: c.list(
        1,
        14,
        c.object({
          name: c.text(32),
          start: c.number(0),
          duration: c.number(0),
          parent: c.optional(c.text(32)),
          kind: c.optional(c.oneOf(SPAN_KINDS)),
        }),
      ),
      compare: c.optional(c.object({ label: c.text(24), total: c.number(0) })),
    });
    const read = c.run(rule, data);
    if (read === undefined) return undefined;
    const earlier = new Set<string>();
    read.spans.forEach((s, i) => {
      if (earlier.has(s.name)) c.fail(`data.spans[${i}].name`, `duplicate name "${s.name}"`);
      if (s.parent !== undefined && !earlier.has(s.parent)) {
        if (s.parent === s.name) c.fail(`data.spans[${i}].parent`, 'a span cannot be its own parent');
        else if (read.spans.some((o) => o.name === s.parent))
          c.fail(`data.spans[${i}].parent`, `"${s.parent}" comes later: a parent must be an earlier span`);
        else c.fail(`data.spans[${i}].parent`, `no span called "${s.parent}"`);
      }
      earlier.add(s.name);
    });
    return c.ok() ? read : undefined;
  },
  Draw,
};
