import codeTheme from '@contracts/code-theme.json' with { type: 'json' };
import { layOutDots } from './browser/dots';
import {
  ADDRESS_LINE,
  ADDRESS_SIZE,
  DOT,
  DOTS_WIDTH,
  GAP,
  INSET,
  NOTE_GAP,
  NOTE_LINE,
  NOTE_SIZE,
  layoutBrowser,
  noteTextWidth,
} from './browser/layout';
import { tooSmall } from './screens/fitImage';
import { Refused } from './screens/Refused';
import { SR_ONLY } from './screens/words';
import { useImageSizes } from './screens/useImageSize';
import type { DrawProps, PictureKind } from '../types';

type Note = { x: number; y: number; text: string };
export type BrowserData = { image: string; alt: string; address?: string; notes?: Note[] };

// A dot moved this far from its place gets a line to a small mark at the place itself. The lines and marks are drawn over the
// dots (under their numbers), in a halo of the on-accent colour: where the place is near, the line would otherwise be under
// the dot and the mark under its neighbour.
const LEADER_FROM = 10;
const MARK = 5;
// The line starts this far from the dot's centre, clear of its number.
const NUMBER_CLEAR = 13;

const percent = (value: number) => `${Math.round(value * 10) / 10}%`;

// The notes in words, for a reader who cannot see the numbered dots: where each is and what it says.
const inWords = ({ alt, address, notes }: BrowserData) =>
  [
    `Screenshot in a browser window${address === undefined ? '' : ` at ${address}`}: ${alt}`,
    ...(notes ?? []).map(
      (note, index) =>
        `Note ${index + 1}, ${percent(note.x)} across and ${percent(note.y)} down: ${note.text}`,
    ),
  ].join('. ');

const badge = {
  flex: 'none',
  width: DOT,
  height: DOT,
  borderRadius: DOT,
  background: 'var(--sw-accent)',
  color: 'var(--sw-on-accent)',
  fontSize: 20,
  fontWeight: 700,
  lineHeight: 1,
} as const;

function Draw({ data, width, height, imageSrc }: DrawProps<BrowserData>) {
  const { image, alt, address, notes = [] } = data;
  const src = imageSrc(image);
  const [loaded] = useImageSizes([src]);
  if (loaded?.state === 'failed')
    return (
      <Refused
        label={alt}
        reason={`images: "${image}" can't be read`}
        width={width}
        height={height}
      />
    );
  if (loaded?.state !== 'done')
    return (
      <figure aria-label={alt} data-drawing="pending" className="m-0" style={{ width, height }} />
    );
  const small = tooSmall(image, loaded.size);
  if (small !== undefined)
    return <Refused label={alt} reason={small} width={width} height={height} />;
  const layout = layoutBrowser({
    width,
    height,
    natural: loaded.size,
    address,
    notes: notes.map((note) => note.text),
  });
  const { frame } = layout;
  const places = notes.map((note) => ({
    x: (note.x / 100) * frame.image.width,
    y: (note.y / 100) * frame.image.height,
  }));
  const laid = layOutDots(places, frame.image, DOT / 2);
  if (laid === undefined)
    return (
      <Refused
        label={alt}
        reason="data.notes: the numbers don't fit apart on this screenshot: use fewer notes or a taller crop"
        width={width}
        height={height}
      />
    );
  const dots = laid.dots;
  const moved = dots.map((dot, index) =>
    Math.hypot(dot.x - places[index]!.x, dot.y - places[index]!.y),
  );
  return (
    <figure
      aria-label={alt}
      data-drawing="done"
      className="m-0 flex items-center justify-center"
      style={{
        width,
        height,
        padding: INSET,
        boxSizing: 'border-box',
        flexDirection: layout.sideBySide ? 'row' : 'column',
        gap: layout.sideBySide ? GAP : 24,
        fontFamily: 'var(--sw-font-body)',
        color: 'var(--sw-ink)',
      }}
    >
      <div
        data-fit="frame"
        data-testid="browser-frame"
        style={{
          flex: 'none',
          width: frame.width,
          height: frame.height,
          boxSizing: 'border-box',
          overflow: 'hidden',
          background: 'var(--sw-card)',
          border: '1px solid var(--sw-grid)',
          borderRadius: 'var(--sw-radius-lg)',
          boxShadow: 'var(--sw-lift)',
        }}
      >
        <div
          className="flex items-center"
          style={{
            height: frame.bar,
            boxSizing: 'border-box',
            padding: '0 20px',
            borderBottom: '1px solid var(--sw-grid)',
          }}
        >
          <span aria-hidden="true" className="flex" style={{ width: DOTS_WIDTH, gap: 8 }}>
            {codeTheme.dots.map((colour) => (
              <i
                key={colour}
                style={{ width: 14, height: 14, borderRadius: 14, background: colour }}
              />
            ))}
          </span>
          {address !== undefined && (
            <span
              data-testid="browser-address"
              className="min-w-0 flex-1 text-center"
              style={{
                background: 'var(--sw-chip)',
                color: 'var(--sw-muted)',
                borderRadius: 'var(--sw-radius-sm)',
                padding: '6px 16px',
                fontSize: ADDRESS_SIZE,
                lineHeight: ADDRESS_LINE,
                overflowWrap: 'anywhere',
                // Balances the dots, so the address stays in the middle of the bar and 16 px clear of them.
                marginRight: DOTS_WIDTH,
              }}
            >
              {address}
            </span>
          )}
        </div>
        <div
          className="flex justify-center"
          style={{ background: 'var(--sw-paper)', height: frame.image.height }}
        >
          <div
            className="relative"
            style={{ width: frame.image.width, height: frame.image.height }}
          >
            <img
              src={src}
              alt=""
              width={frame.image.width}
              height={frame.image.height}
              style={{ display: 'block', width: frame.image.width, height: frame.image.height }}
            />
            <svg
              aria-hidden="true"
              width={frame.image.width}
              height={frame.image.height}
              className="absolute left-0 top-0"
              style={{ overflow: 'visible', zIndex: 1 }}
            >
              {moved.map(
                (distance, index) =>
                  distance > LEADER_FROM && (
                    <g key={index} data-testid="browser-leader">
                      {distance > NUMBER_CLEAR + MARK &&
                        [
                          { stroke: 'var(--sw-on-accent)', strokeWidth: 6 },
                          { stroke: 'var(--sw-accent)', strokeWidth: 2.5 },
                        ].map((look) => (
                          <line
                            key={look.strokeWidth}
                            x1={
                              dots[index]!.x +
                              ((places[index]!.x - dots[index]!.x) * NUMBER_CLEAR) / distance
                            }
                            y1={
                              dots[index]!.y +
                              ((places[index]!.y - dots[index]!.y) * NUMBER_CLEAR) / distance
                            }
                            x2={places[index]!.x}
                            y2={places[index]!.y}
                            strokeLinecap="round"
                            {...look}
                          />
                        ))}
                      <circle
                        cx={places[index]!.x}
                        cy={places[index]!.y}
                        r={MARK}
                        fill="var(--sw-accent)"
                        stroke="var(--sw-on-accent)"
                        strokeWidth={2}
                      />
                    </g>
                  ),
              )}
            </svg>
            {notes.map((_, index) => (
              <span
                key={index}
                aria-hidden="true"
                data-testid="browser-dot"
                className="absolute flex items-center justify-center"
                style={{
                  ...badge,
                  left: dots[index]!.x - DOT / 2,
                  top: dots[index]!.y - DOT / 2,
                  border: '3px solid var(--sw-on-accent)',
                  boxSizing: 'border-box',
                  boxShadow: 'var(--sw-lift)',
                }}
              >
                <span style={{ position: 'relative', zIndex: 2 }}>{index + 1}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
      {notes.length > 0 && (
        <ol
          aria-hidden="true"
          data-testid="browser-notes"
          className="m-0 flex list-none flex-col p-0"
          style={{ width: layout.notesWidth, gap: NOTE_GAP }}
        >
          {notes.map((note, index) => (
            <li key={index} className="flex items-center" style={{ gap: 16 }}>
              <span className="flex items-center justify-center" style={badge}>
                {index + 1}
              </span>
              <span
                style={{
                  width: noteTextWidth(layout.notesWidth),
                  fontSize: NOTE_SIZE,
                  lineHeight: NOTE_LINE,
                  fontWeight: 600,
                  overflowWrap: 'anywhere',
                }}
              >
                {note.text}
              </span>
            </li>
          ))}
        </ol>
      )}
      <figcaption style={SR_ONLY}>{inWords(data)}</figcaption>
    </figure>
  );
}

export const kind: PictureKind<BrowserData> = {
  name: 'browser',
  check(data, c) {
    const rule = c.object({
      image: c.image,
      alt: c.text(160),
      address: c.optional(c.text(60)),
      notes: c.optional(
        c.list(1, 5, c.object({ x: c.number(0, 100), y: c.number(0, 100), text: c.text(60) })),
      ),
    });
    const read = c.run(rule, data);
    return read === undefined || !c.ok() ? undefined : read;
  },
  Draw,
};
