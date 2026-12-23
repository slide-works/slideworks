import { useMemo, useRef } from 'react';
import { fontOf, useDrawTokens } from '../../drawings/tokens';
import { Icon } from '../../slides/blocks/Icon';
import type { DrawProps, PictureKind } from '../types';
import { coloursOf } from './sequence/colours';
import { BAR_HALF, layoutSequence } from './sequence/layout';
import { headPath, linePath } from './sequence/shapes';
import { MESSAGE_KINDS, type SequenceData } from './sequence/types';
import { inWords } from './sequence/words';
import { PictureWait, usePictureFonts } from './pictureFonts';
import { VISUALLY_HIDDEN, meterOf } from './timeShared';

const DASH = '9 8';
const LINE_WIDTH = 2.6;
const WEIGHTS = [400, 500, 600, 700];

function Draw({ data, width, height, tone: surface }: DrawProps<SequenceData>) {
  const ref = useRef<HTMLElement>(null);
  const tokens = useDrawTokens(ref, surface);
  const fonts = usePictureFonts(
    tokens,
    [...data.actors.map((a) => a.label), ...data.messages.map((m) => m.text)],
    WEIGHTS,
  );
  const family = tokens?.fontBody;
  const ready = fonts.state === 'ready' && tokens !== undefined && family !== undefined;
  const dataKey = JSON.stringify(data);
  const result = useMemo(
    () =>
      ready
        ? layoutSequence(JSON.parse(dataKey) as SequenceData, meterOf(family), { width, height })
        : undefined,
    [ready, family, dataKey, width, height],
  );
  const colours = tokens === undefined ? undefined : coloursOf(tokens);
  const placed = result !== undefined && 'placed' in result ? result.placed : undefined;
  const error = result !== undefined && 'error' in result ? result.error : undefined;
  const state = result === undefined ? undefined : error === undefined ? 'done' : 'failed';

  return (
    <figure
      ref={ref}
      aria-label={`Sequence diagram of ${data.actors.length} actors and ${data.messages.length} ${data.messages.length === 1 ? 'message' : 'messages'}`}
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
          <svg
            width={width}
            height={height}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{ position: 'absolute', left: 0, top: 0 }}
          >
            {placed.actors.map((a, i) => (
              <path
                key={i}
                data-lifeline={i}
                d={`M${a.x} ${placed.lifeTop}V${placed.lifeBottom}`}
                stroke={colours.lifeline}
                strokeWidth={2}
              />
            ))}
            {placed.bars.map((b) => (
              <rect
                key={b.actor}
                data-fit="bar"
                data-bar={b.actor}
                x={b.x - BAR_HALF}
                y={b.top}
                width={BAR_HALF * 2}
                height={b.bottom - b.top}
                rx={BAR_HALF}
                fill={colours.barFill}
                stroke={colours.line}
                strokeWidth={2}
              />
            ))}
            {data.messages.map((m, i) => {
              const p = placed.messages[i]!;
              const kind = m.kind ?? 'call';
              const colour = m.highlight === true ? colours.accentLine : colours.line;
              const filled = kind !== 'async';
              return (
                <g
                  key={i}
                  data-message={i}
                  data-kind={kind}
                  data-highlight={m.highlight === true ? 'true' : 'false'}
                  stroke={colour}
                  strokeWidth={m.highlight === true ? LINE_WIDTH + 0.8 : LINE_WIDTH}
                >
                  <path
                    data-line=""
                    d={linePath(p, filled)}
                    strokeDasharray={kind === 'reply' ? DASH : undefined}
                  />
                  <path
                    data-head=""
                    data-head-style={filled ? 'filled' : 'open'}
                    d={headPath(p, filled)}
                    fill={filled ? colour : 'none'}
                  />
                </g>
              );
            })}
          </svg>
          {data.actors.map((a, i) => {
            const p = placed.actors[i]!;
            const tile = placed.level.tile;
            return (
              <div
                key={i}
                data-fit="card"
                data-actor={i}
                style={{
                  position: 'absolute',
                  left: p.cardX,
                  top: p.cardY,
                  width: p.cardW,
                  height: p.cardH,
                  boxSizing: 'border-box',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '0 16px',
                  borderRadius: 18,
                  background: colours.card.fill,
                  border: `1.5px solid ${colours.card.border}`,
                  boxShadow: 'var(--sw-lift)',
                }}
              >
                {a.icon !== undefined && (
                  <span
                    aria-hidden="true"
                    style={{
                      flex: 'none',
                      width: tile,
                      height: tile,
                      borderRadius: 12,
                      background: colours.card.tile,
                      color: colours.card.icon,
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <Icon name={a.icon} size={Math.round(tile * 0.6)} />
                  </span>
                )}
                <span
                  style={{
                    fontSize: placed.level.actorSize,
                    fontWeight: 600,
                    lineHeight: 1.2,
                    whiteSpace: 'nowrap',
                    color: colours.card.label,
                  }}
                >
                  {a.label}
                </span>
              </div>
            );
          })}
          {data.messages.map((m, i) => {
            const p = placed.messages[i]!;
            return (
              <span
                key={i}
                data-message-text={i}
                style={{
                  position: 'absolute',
                  left: p.textX,
                  top: p.textY,
                  width: p.textW,
                  fontSize: placed.level.size,
                  fontWeight: p.weight,
                  lineHeight: `${placed.lineHeight}px`,
                  whiteSpace: 'nowrap',
                  color:
                    m.highlight === true
                      ? colours.accentText
                      : m.kind === 'reply'
                        ? colours.reply
                        : colours.text,
                }}
              >
                {m.text}
              </span>
            );
          })}
        </div>
      )}
      <figcaption style={VISUALLY_HIDDEN}>{inWords(data)}</figcaption>
    </figure>
  );
}

export const kind: PictureKind<SequenceData> = {
  name: 'sequence',
  check(data, c) {
    const rule = c.object({
      actors: c.list(
        2,
        6,
        c.object({ id: c.text(20), label: c.text(20), icon: c.optional(c.icon) }),
      ),
      messages: c.list(
        1,
        12,
        c.object({
          from: c.text(20),
          to: c.text(20),
          text: c.text(40),
          kind: c.optional(c.oneOf(MESSAGE_KINDS)),
          highlight: c.optional(c.bool),
        }),
      ),
    });
    const read = c.run(rule, data);
    if (read === undefined) return undefined;
    const ids = new Set<string>();
    read.actors.forEach((a, i) => {
      if (ids.has(a.id)) c.fail(`data.actors[${i}].id`, `duplicate id "${a.id}"`);
      ids.add(a.id);
    });
    read.messages.forEach((m, i) => {
      if (!ids.has(m.from)) c.fail(`data.messages[${i}].from`, `no actor called "${m.from}"`);
      if (!ids.has(m.to)) c.fail(`data.messages[${i}].to`, `no actor called "${m.to}"`);
    });
    return c.ok() ? read : undefined;
  },
  Draw,
};
