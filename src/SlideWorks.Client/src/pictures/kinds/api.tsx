import { useEffect, useRef, useState } from 'react';
import { columnsOf } from '../../drawings/codeFit';
import { highlight, plainLines, type CodeLine } from '../../drawings/highlight';
import { useDrawTokens, windowToneFor } from '../../drawings/tokens';
import type { DrawProps, PictureKind, PictureTone } from '../types';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

export type ApiData = {
  method: (typeof METHODS)[number];
  path: string;
  request?: string;
  status: number;
  response: string;
  note?: string;
};

// The tone of a method or status: the accent, or good (2xx), warn (3xx and 4xx), bad (5xx). Colour never carries the
// meaning alone: the number is always shown.
type Tone = { ink: string; soft: string };
const ACCENT: Tone = { ink: 'var(--sw-accent-dark)', soft: 'var(--sw-accent-light)' };
const GOOD: Tone = { ink: 'var(--sw-good-ink)', soft: 'var(--sw-good-soft)' };
const WARN: Tone = { ink: 'var(--sw-warn-ink)', soft: 'var(--sw-warn-soft)' };
const BAD: Tone = { ink: 'var(--sw-bad-ink)', soft: 'var(--sw-bad-soft)' };

export function statusTone(status: number): Tone {
  if (status >= 500) return BAD;
  if (status >= 300) return WARN;
  return GOOD;
}

// The text in both cards is drawn in one size: the largest from 32 px down to 20 px at which both bodies fit their card.
const MIN_SIZE = 20;
const MAX_SIZE = 32;
const HEAD_SIZE = 24;
// JetBrains Mono's advance as a share of its size, with a little room so an estimate errs on the side of a smaller size.
const ADVANCE = 0.61;
const LINE = 1.6;
const HEAD_LINE = 1.4;
const ARROW = 64;
// Room around the cards, so their shadows are not cut off at the picture's edge.
const INSET = 16;
const PAD = 32;
const GAP = 24;
// Narrow slots stack the two cards; wide ones put them side by side.
const STACK_BELOW = 1200;
const BODY_PAD_Y = PAD * 0.75;

// How many lines a text takes at `columns` characters across: it breaks at spaces, and a word longer than a line breaks
// anywhere, as white-space: pre-wrap with overflow-wrap: anywhere does. A wide (Japanese, Chinese or Korean) character
// takes two columns, as codeFit counts it.
export function wrappedLines(text: string, columns: number): number {
  let total = 0;
  for (const line of text.split('\n')) {
    let used = 0;
    let rows = 1;
    for (const word of line.split(/(?<= )/)) {
      let length = columnsOf(word);
      if (used + columnsOf(word.trimEnd()) > columns && used > 0) {
        rows += 1;
        used = 0;
      }
      while (length > columns) {
        rows += 1;
        length -= columns;
      }
      used += length;
    }
    total += rows;
  }
  return total;
}

type Fit = { head?: string; hasTrail: boolean; aside?: string; body: string };

// The height of a card's header: the tag, or the path when it wraps onto more lines.
function headerHeight(cardWidth: number, { head, hasTrail, aside }: Fit): number {
  const tag = 22 * 1.2 + 12;
  if (head === undefined) return 36 + 1 + tag;
  const reserved =
    PAD * 2 + 16 * 2 + 130 + (hasTrail ? 130 : 0) + (aside ? aside.length * 13 + 16 : 0);
  const columns = Math.max(1, Math.floor((cardWidth - reserved) / (ADVANCE * HEAD_SIZE)));
  const lines = wrappedLines(head, columns);
  return 36 + 1 + Math.max(tag, lines * HEAD_SIZE * HEAD_LINE);
}

// The type size of both bodies: the largest whole number from 32 down to 20 at which each body fits under its header
// in its card, so the type grows to fill the card and both sides match.
export function bodySize(cardWidth: number, cardHeight: number, cards: Fit[]): number {
  for (let size = MAX_SIZE; size > MIN_SIZE; size--) {
    const fits = cards.every((card) => {
      const columns = Math.max(1, Math.floor((cardWidth - PAD * 2) / (ADVANCE * size)));
      const room = cardHeight - headerHeight(cardWidth, card) - BODY_PAD_Y * 2;
      return wrappedLines(card.body, columns) * size * LINE <= room;
    });
    if (fits) return size;
  }
  return MIN_SIZE;
}

// The data in words, for a reader who cannot see the cards. Not drawn.
const VISUALLY_HIDDEN = {
  position: 'absolute',
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: 'hidden',
  clip: 'rect(0, 0, 0, 0)',
  whiteSpace: 'nowrap',
} as const;

const inWords = ({ method, path, request, status, response, note }: ApiData) =>
  [
    `${method} ${path} answers ${status}${note ? ` (${note})` : ''}.`,
    request === undefined ? undefined : `The request body is: ${request}`,
    `The response body is: ${response}`,
  ]
    .filter((part) => part !== undefined)
    .join(' ');

const isJson = (text: string) => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

// A body: coloured as JSON when it is JSON, else plain. The colours load after the first draw, in the same boxes, so
// nothing moves. While they load it says pending (C3); if they fail it stays plain and readable, and says failed with
// no reason, because nothing is lost.
function Body({ text, size, tone }: { text: string; size: number; tone: PictureTone }) {
  const json = isJson(text);
  const key = `${tone}\n${text}`;
  const [drawn, setDrawn] = useState<{ key: string; lines: CodeLine[] | null }>();
  useEffect(() => {
    if (!json) return;
    let current = true;
    highlight(text, 'json', tone).then(
      (lines) => current && setDrawn({ key, lines }),
      () => current && setDrawn({ key, lines: null }),
    );
    return () => {
      current = false;
    };
  }, [json, key, text, tone]);

  const ready = drawn?.key === key ? drawn : undefined;
  const lines = ready?.lines ?? plainLines(text);
  const state = !json
    ? undefined
    : ready === undefined
      ? 'pending'
      : ready.lines
        ? 'done'
        : 'failed';
  return (
    <pre
      data-drawing={state}
      style={{
        margin: 0,
        padding: `${BODY_PAD_Y}px ${PAD}px`,
        fontFamily: 'var(--sw-font-code)',
        fontSize: size,
        lineHeight: LINE,
        fontVariantLigatures: 'none',
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        color: 'var(--sw-ink)',
      }}
    >
      {lines.map((line, row) => (
        <span key={row} style={{ display: 'block', minHeight: `${LINE}em` }}>
          {line.map((token, index) => (
            <span
              key={index}
              style={token.colour === undefined ? undefined : { color: token.colour }}
            >
              {token.content}
            </span>
          ))}
        </span>
      ))}
    </pre>
  );
}

function Tag({ tone, children }: { tone: Tone; children: string }) {
  return (
    <span
      className="shrink-0"
      style={{
        background: tone.soft,
        color: tone.ink,
        borderRadius: 'var(--sw-radius-sm)',
        padding: '6px 14px',
        fontSize: 22,
        fontWeight: 700,
        lineHeight: 1.2,
      }}
    >
      {children}
    </span>
  );
}

type Pill = { text: string; tone: Tone };

type CardProps = {
  width: number;
  height: number;
  lead: Pill;
  head?: string;
  trail?: Pill;
  aside?: string;
  body: string;
  label: string;
  size: number;
  tone: PictureTone;
};

function Card({ width, height, lead, head, trail, aside, body, label, size, tone }: CardProps) {
  return (
    <section
      data-fit="card"
      aria-label={label}
      style={{
        width,
        height,
        overflow: 'hidden',
        background: 'var(--sw-card)',
        border: '1px solid var(--sw-grid)',
        borderRadius: 'var(--sw-radius-lg)',
        boxShadow: 'var(--sw-lift)',
      }}
    >
      <header
        className="flex items-center gap-4"
        style={{ padding: `18px ${PAD}px`, borderBottom: '1px solid var(--sw-grid)' }}
      >
        <Tag tone={lead.tone}>{lead.text}</Tag>
        {head !== undefined && (
          <span
            className="min-w-0"
            style={{
              fontFamily: 'var(--sw-font-code)',
              fontSize: HEAD_SIZE,
              lineHeight: HEAD_LINE,
              overflowWrap: 'anywhere',
              color: 'var(--sw-ink)',
            }}
          >
            {head}
          </span>
        )}
        {aside !== undefined && (
          <span
            className="ml-auto"
            style={{ fontSize: 22, color: 'var(--sw-muted)', fontWeight: 600 }}
          >
            {aside}
          </span>
        )}
        {trail !== undefined && (
          <span className={aside === undefined ? 'ml-auto' : ''}>
            <Tag tone={trail.tone}>{trail.text}</Tag>
          </span>
        )}
      </header>
      <Body text={body} size={size} tone={tone} />
    </section>
  );
}

// A request and its response side by side (stacked in a narrow slot). The method is drawn in the accent, the status in
// good, warn or bad with its number.
function Draw({ data, width, height, tone: surface }: DrawProps<ApiData>) {
  const ref = useRef<HTMLElement>(null);
  const tokens = useDrawTokens(ref, surface);
  // The code colours follow the card's real colour, not the surface setting: Midnight's light surface has a dark card
  // (D15). The surface stands in for the one render before the tokens are read.
  const tone = tokens === undefined ? surface : windowToneFor(tokens.card);
  const { method, path, request, status, response, note } = data;
  const sideBySide = width >= STACK_BELOW;
  const both = request !== undefined;
  const innerWidth = width - INSET * 2;
  const innerHeight = height - INSET * 2;
  const cardWidth = both && sideBySide ? (innerWidth - GAP * 2 - ARROW) / 2 : innerWidth;
  const cardHeight = both && !sideBySide ? (innerHeight - GAP * 2 - ARROW) / 2 : innerHeight;
  const size = bodySize(cardWidth, cardHeight, [
    ...(both ? [{ head: path, hasTrail: false, body: request }] : []),
    { head: both ? undefined : path, hasTrail: !both, aside: note, body: response },
  ]);
  const methodPill = { text: method, tone: ACCENT };
  const statusPill = { text: String(status), tone: statusTone(status) };
  return (
    <figure
      ref={ref}
      aria-label={`${method} ${path} answers ${status}${note ? `, ${note}` : ''}`}
      data-code-font=""
      className="m-0 flex items-center justify-between"
      style={{
        width,
        height,
        padding: INSET,
        flexDirection: sideBySide ? 'row' : 'column',
        fontFamily: 'var(--sw-font-body)',
      }}
    >
      {both ? (
        <>
          <Card
            width={cardWidth}
            height={cardHeight}
            lead={methodPill}
            head={path}
            body={request}
            label="Request"
            size={size}
            tone={tone}
          />
          <span
            aria-hidden="true"
            className="flex shrink-0 items-center justify-center"
            style={{
              width: ARROW,
              height: ARROW,
              borderRadius: ARROW,
              background: 'var(--sw-accent)',
              color: 'var(--sw-card)',
              fontSize: 36,
              fontWeight: 700,
            }}
          >
            {sideBySide ? '→' : '↓'}
          </span>
          <Card
            width={cardWidth}
            height={cardHeight}
            lead={statusPill}
            aside={note}
            body={response}
            label="Response"
            size={size}
            tone={tone}
          />
        </>
      ) : (
        <Card
          width={cardWidth}
          height={cardHeight}
          lead={methodPill}
          head={path}
          trail={statusPill}
          aside={note}
          body={response}
          label="Response"
          size={size}
          tone={tone}
        />
      )}
      <figcaption style={VISUALLY_HIDDEN}>{inWords(data)}</figcaption>
    </figure>
  );
}

export const kind: PictureKind<ApiData> = {
  name: 'api',
  check(data, c) {
    const rule = c.object({
      method: c.oneOf(METHODS),
      path: c.text(80),
      request: c.optional(c.text(600, { lines: true })),
      status: c.whole(100, 599),
      response: c.text(900, { lines: true }),
      note: c.optional(c.text(80)),
    });
    const read = c.run(rule, data);
    if (read === undefined) return undefined;
    if (read.method === 'GET' && read.request !== undefined)
      c.fail('data.request', 'not allowed with GET');
    return c.ok() ? read : undefined;
  },
  Draw,
};
