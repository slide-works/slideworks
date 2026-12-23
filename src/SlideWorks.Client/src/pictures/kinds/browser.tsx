import codeTheme from '@contracts/code-theme.json' with { type: 'json' };
import { spreadDots } from './browser/dots';
import {
  ADDRESS_LINE,
  ADDRESS_SIZE,
  DOT,
  GAP,
  INSET,
  NOTE_GAP,
  NOTE_LINE,
  NOTE_SIZE,
  layoutBrowser,
  noteTextWidth,
} from './browser/layout';
import { SR_ONLY } from './screens/words';
import { useImageSizes } from './screens/useImageSize';
import type { DrawProps, PictureKind } from '../types';

type Note = { x: number; y: number; text: string };
export type BrowserData = { image: string; alt: string; address?: string; notes?: Note[] };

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
  if (loaded?.state !== 'done') {
    return (
      <figure
        aria-label={alt}
        data-drawing={loaded?.state === 'failed' ? 'failed' : 'pending'}
        data-drawing-error={
          loaded?.state === 'failed' ? `images: "${image}" can't be read` : undefined
        }
        className="m-0"
        style={{ width, height }}
      />
    );
  }
  const layout = layoutBrowser({
    width,
    height,
    natural: loaded.size,
    address,
    notes: notes.map((note) => note.text),
  });
  const { frame } = layout;
  const dots = spreadDots(
    notes.map((note) => ({
      x: (note.x / 100) * frame.image.width,
      y: (note.y / 100) * frame.image.height,
    })),
    frame.image,
    DOT / 2,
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
          <span aria-hidden="true" className="flex" style={{ width: 66, gap: 8 }}>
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
                // Balances the dots, so the address stays in the middle of the bar.
                marginRight: 66,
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
                  border: '3px solid var(--sw-card)',
                  boxSizing: 'border-box',
                  boxShadow: 'var(--sw-lift)',
                }}
              >
                {index + 1}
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
          style={{ width: layout.notesWidth, gap: NOTE_GAP, height: layout.notesHeight }}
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
