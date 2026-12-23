import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { fontOf, useDrawTokens } from '../../drawings/tokens';
import { Icon } from '../../slides/blocks/Icon';
import type { DrawProps, PictureKind } from '../types';
import { coloursOf, type CardColours } from './architecture/colours';
import { CARD, EDGE_LABEL_HEIGHT, measureSizes, place, type Placed } from './architecture/layout';
import { loadFonts, TEXT, wordsOf } from './architecture/measure';
import { headPath, roundedPath } from './architecture/route';
import type { ArchitectureData, Rect } from './architecture/types';
import { inWords } from './architecture/words';

const DIRECTIONS = ['right', 'down'] as const;
const TONES = ['normal', 'accent', 'quiet'] as const;

// Room around the diagram, so a card's shadow is not cut off at the picture's edge.
const INSET = 16;
const LINE_WIDTH = 2.6;
const DOTS = '2 9';

// The data in words, in Tailwind's sr-only style: not drawn, and the fit check skips it.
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

// The reason a diagram failed: a refusal that names its field in the data says just that; anything else is wrapped.
function reasonOf(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.startsWith('data.') ? message : `the diagram could not be placed: ${message}`;
}

type Result = { key: string; placed?: Placed; error?: string };

const inside = (outer: Rect, x: number, y: number) =>
  x >= outer.x && x <= outer.x + outer.width && y >= outer.y && y <= outer.y + outer.height;

function Card({
  rect,
  index,
  node,
  colours,
  face,
}: {
  rect: Rect;
  index: number;
  node: ArchitectureData['nodes'][number];
  colours: CardColours;
  face: ReturnType<typeof fontOf>;
}) {
  return (
    <div
      data-fit="card"
      data-node={index}
      data-tone={node.tone ?? 'normal'}
      style={{
        position: 'absolute',
        left: rect.x,
        top: rect.y,
        width: rect.width,
        height: rect.height,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        gap: CARD.gap,
        padding: `0 ${CARD.padX}px`,
        borderRadius: 22,
        background: colours.fill,
        border: `1.5px ${colours.borderStyle} ${colours.border}`,
        boxShadow: colours.lift ? 'var(--sw-lift)' : undefined,
        ...face,
      }}
    >
      {node.icon !== undefined && (
        <span
          aria-hidden="true"
          style={{
            flex: 'none',
            width: CARD.tile,
            height: CARD.tile,
            borderRadius: 14,
            background: colours.tile,
            color: colours.icon,
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <Icon name={node.icon} size={28} />
        </span>
      )}
      <span style={{ display: 'block', minWidth: 0 }}>
        <span
          style={{
            display: 'block',
            fontSize: TEXT.label.size,
            fontWeight: TEXT.label.weight,
            lineHeight: 1.25,
            letterSpacing: '-0.01em',
            whiteSpace: 'nowrap',
            color: colours.label,
          }}
        >
          {node.label}
        </span>
        {node.detail !== undefined && (
          <span
            style={{
              display: 'block',
              fontSize: TEXT.detail.size,
              fontWeight: TEXT.detail.weight,
              lineHeight: 1.3,
              whiteSpace: 'nowrap',
              color: colours.detail,
            }}
          >
            {node.detail}
          </span>
        )}
      </span>
    </div>
  );
}

// Cards and arrows, placed by elkjs. React draws the cards and an SVG draws the arrows from elkjs' points; elkjs is loaded
// when a diagram is first drawn, in a chunk of its own. The picture says pending until the layout is done, then done; if
// elkjs cannot be loaded or cannot lay the graph out it says failed with the reason.
function Draw({ data, width, height, tone: surface }: DrawProps<ArchitectureData>) {
  const ref = useRef<HTMLElement>(null);
  const tokens = useDrawTokens(ref, surface);
  const family = tokens?.fontBody;
  const dataKey = JSON.stringify(data);
  const key = `${family}\n${dataKey}`;
  const [result, setResult] = useState<Result>();

  useEffect(() => {
    if (family === undefined) return;
    let current = true;
    (async () => {
      const drawn = JSON.parse(dataKey) as ArchitectureData;
      // The exact text, in every weight it is set in, is awaited before it is measured.
      await loadFonts(family, wordsOf(drawn));
      const sizes = measureSizes(drawn, family);
      const { default: Elk } = await import('elkjs/lib/elk.bundled.js');
      const placed = await place(new Elk(), drawn, sizes);
      if (current) setResult({ key, placed });
    })().catch((error: unknown) => {
      if (current)
        setResult({
          key,
          error: reasonOf(error),
        });
    });
    return () => {
      current = false;
    };
  }, [key, family, dataKey]);

  // A result that belongs to other data, a other face or another tone is never drawn: the picture is pending again.
  const ready = result?.key === key ? result : undefined;
  const colours = tokens === undefined ? undefined : coloursOf(tokens);
  const placed = ready?.placed;
  const scale =
    placed === undefined
      ? 1
      : Math.min(1, (width - INSET * 2) / placed.width, (height - INSET * 2) / placed.height);
  const state = ready === undefined ? 'pending' : ready.error === undefined ? 'done' : 'failed';
  const groups = data.groups ?? [];
  const stage: CSSProperties | undefined =
    placed === undefined
      ? undefined
      : {
          position: 'absolute',
          left: (width - placed.width * scale) / 2,
          top: (height - placed.height * scale) / 2,
          width: placed.width,
          height: placed.height,
          transform: `scale(${scale})`,
          transformOrigin: '0 0',
        };

  return (
    <figure
      ref={ref}
      aria-label={`Diagram of ${data.nodes.length} boxes and ${data.edges.length} ${data.edges.length === 1 ? 'arrow' : 'arrows'}`}
      data-drawing={state}
      data-drawing-error={ready?.error}
      className="m-0"
      style={{
        position: 'relative',
        width,
        height,
        ...(tokens === undefined ? {} : fontOf(tokens)),
      }}
    >
      {placed !== undefined &&
        stage !== undefined &&
        colours !== undefined &&
        tokens !== undefined && (
          <div aria-hidden="true" style={stage}>
            {groups.map((g, i) => {
              const rect = placed.groups[i]!;
              return (
                <div
                  key={i}
                  data-fit="group"
                  data-group={i}
                  style={{
                    position: 'absolute',
                    left: rect.x,
                    top: rect.y,
                    width: rect.width,
                    height: rect.height,
                    borderRadius: 28,
                    background: colours.frame,
                  }}
                >
                  <span
                    style={{
                      position: 'absolute',
                      left: placed.titles[i]!.x - rect.x,
                      top: placed.titles[i]!.y - rect.y,
                      fontSize: TEXT.group.size,
                      fontWeight: TEXT.group.weight,
                      lineHeight: 1.3,
                      whiteSpace: 'nowrap',
                      color: colours.frameLabel,
                    }}
                  >
                    {g.label}
                  </span>
                </div>
              );
            })}
            <svg
              width={placed.width}
              height={placed.height}
              fill="none"
              stroke={colours.line}
              strokeWidth={LINE_WIDTH}
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}
            >
              {data.edges.map((edge, i) => (
                <g key={i} data-edge={i}>
                  <path
                    data-line=""
                    d={roundedPath(placed.edges[i]!.points)}
                    strokeDasharray={edge.dashed === true ? DOTS : undefined}
                  />
                  <path data-head="" d={headPath(placed.edges[i]!.points)} />
                </g>
              ))}
            </svg>
            {data.nodes.map((node, i) => (
              <Card
                key={i}
                rect={placed.nodes[i]!}
                index={i}
                node={node}
                colours={colours.card[node.tone ?? 'normal']}
                face={fontOf(tokens)}
              />
            ))}
            {data.edges.map((edge, i) => {
              const label = placed.edges[i]!.label;
              if (label === undefined) return null;
              const framed = placed.groups.some((g) =>
                inside(g, label.x + label.width / 2, label.y + label.height / 2),
              );
              return (
                <span
                  key={i}
                  data-edge-label={i}
                  style={{
                    position: 'absolute',
                    left: label.x,
                    top: label.y,
                    width: label.width,
                    height: EDGE_LABEL_HEIGHT,
                    boxSizing: 'border-box',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 10,
                    background: framed ? colours.frame : colours.ground,
                    fontSize: TEXT.edge.size,
                    fontWeight: TEXT.edge.weight,
                    lineHeight: 1.2,
                    whiteSpace: 'nowrap',
                    color: framed ? colours.edgeText.framed : colours.edgeText.plain,
                  }}
                >
                  {edge.label}
                </span>
              );
            })}
          </div>
        )}
      <figcaption style={VISUALLY_HIDDEN}>{inWords(data)}</figcaption>
    </figure>
  );
}

export const kind: PictureKind<ArchitectureData> = {
  name: 'architecture',
  check(data, c) {
    const rule = c.object({
      direction: c.optional(c.oneOf(DIRECTIONS)),
      groups: c.optional(c.list(1, 4, c.object({ id: c.text(20), label: c.text(24) }))),
      nodes: c.list(
        2,
        12,
        c.object({
          id: c.text(20),
          label: c.text(24),
          detail: c.optional(c.text(32)),
          icon: c.optional(c.icon),
          group: c.optional(c.text(20)),
          tone: c.optional(c.oneOf(TONES)),
        }),
      ),
      edges: c.list(
        1,
        16,
        c.object({
          from: c.text(20),
          to: c.text(20),
          label: c.optional(c.text(20)),
          dashed: c.optional(c.bool),
        }),
      ),
    });
    const read = c.run(rule, data);
    if (read === undefined) return undefined;

    const groupIds = new Set<string>();
    read.groups?.forEach((g, i) => {
      if (groupIds.has(g.id)) c.fail(`data.groups[${i}].id`, `duplicate id "${g.id}"`);
      groupIds.add(g.id);
    });
    const nodeIds = new Set<string>();
    read.nodes.forEach((n, i) => {
      if (nodeIds.has(n.id)) c.fail(`data.nodes[${i}].id`, `duplicate id "${n.id}"`);
      nodeIds.add(n.id);
      if (n.group !== undefined && !groupIds.has(n.group))
        c.fail(`data.nodes[${i}].group`, `no group called "${n.group}"`);
    });
    read.groups?.forEach((g, i) => {
      const held = read.nodes.filter((n) => n.group === g.id).length;
      if (held === 0) c.fail(`data.groups[${i}]`, `no node is in group "${g.id}"`);
      else if (held === 1)
        c.fail(`data.groups[${i}]`, `group "${g.id}" holds one node: a group needs at least 2`);
    });
    read.edges.forEach((e, i) => {
      if (!nodeIds.has(e.from)) c.fail(`data.edges[${i}].from`, `no node called "${e.from}"`);
      if (!nodeIds.has(e.to)) c.fail(`data.edges[${i}].to`, `no node called "${e.to}"`);
      if (e.from === e.to && nodeIds.has(e.from))
        c.fail(`data.edges[${i}].to`, 'an arrow cannot go from a box to itself');
    });
    return c.ok() ? read : undefined;
  },
  Draw,
};
