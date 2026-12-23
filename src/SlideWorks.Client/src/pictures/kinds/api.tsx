import type { DrawProps, PictureKind } from '../types';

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

const BODY_SIZE = 24;
const ARROW = 64;
// Room around the cards, so their shadows are not cut off at the picture's edge.
const INSET = 16;
const PAD = 32;
const GAP = 24;
// Narrow slots stack the two cards; wide ones put them side by side.
const STACK_BELOW = 1200;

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
};

function Card({ width, height, lead, head, trail, aside, body, label }: CardProps) {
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
              fontFamily: 'var(--sw-font-mono)',
              fontSize: BODY_SIZE,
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
      <pre
        style={{
          margin: 0,
          padding: `${PAD * 0.75}px ${PAD}px`,
          fontFamily: 'var(--sw-font-mono)',
          fontSize: BODY_SIZE,
          lineHeight: 1.6,
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          color: 'var(--sw-ink)',
        }}
      >
        {body}
      </pre>
    </section>
  );
}

// A request and its response side by side (stacked in a narrow slot). The method is drawn in the accent, the status in
// good, warn or bad with its number.
function Draw({ data, width, height }: DrawProps<ApiData>) {
  const { method, path, request, status, response, note } = data;
  const sideBySide = width >= STACK_BELOW;
  const both = request !== undefined;
  const innerWidth = width - INSET * 2;
  const innerHeight = height - INSET * 2;
  const cardWidth = both && sideBySide ? (innerWidth - GAP * 2 - ARROW) / 2 : innerWidth;
  const cardHeight = both && !sideBySide ? (innerHeight - GAP * 2 - ARROW) / 2 : innerHeight;
  const methodPill = { text: method, tone: ACCENT };
  const statusPill = { text: String(status), tone: statusTone(status) };
  return (
    <figure
      aria-label={`${method} ${path} answers ${status}${note ? `, ${note}` : ''}`}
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
        />
      )}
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
