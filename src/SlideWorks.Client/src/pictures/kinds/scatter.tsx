import { useId, useRef } from 'react';
import { useDrawTokens, type DrawTokens } from '../../drawings/tokens';
import type { Checker, Rule } from '../check';
import type { DrawProps, PictureKind } from '../types';
import { afterRead } from './afterRead';
import { cleanNumber, textWidth, VISUALLY_HIDDEN } from './changeShared';
import { PictureWait, usePictureFonts } from './pictureFonts';
import { coloursOf } from './scatter/colours';
import { axisOf, dotsOf } from './scatter/geometry';
import {
  countWords,
  layoutScatter,
  RING,
  SIZE,
  TICK_BELOW,
  TREND,
  xTitleOf,
  yTitleOf,
  type ScatterLayout,
} from './scatter/layout';
import { Mark, SHAPES } from './scatter/marks';
import { wordsOf } from './scatter/words';

export type ScatterData = {
  x: string;
  y: string;
  groups: { name: string; highlight?: boolean; dots: [number, number][] }[];
  // `dot` is the dot's place in its group's list, counted from 1.
  names?: { group: string; dot: number; label: string }[];
  // Left out means true.
  trend?: boolean;
};

type Group = ScatterData['groups'][number];
type Name = NonNullable<ScatterData['names']>[number];

const LEAST_DOTS = 3;
const MOST_DOTS = 300;
const LIMIT = 1e12;

function checkGroups(groups: readonly { group: Group; path: string }[], c: Checker) {
  const seen = new Set<string>();
  for (const { group, path } of groups) {
    if (seen.has(group.name)) c.fail(`${path}.name`, 'used by another group');
    seen.add(group.name);
  }
  if (groups.filter(({ group }) => group.highlight === true).length > 1)
    c.fail('data.groups', 'at most one group can be highlighted');
}

// The rules that need every group.
function checkDots(groups: readonly Group[], trend: boolean, c: Checker) {
  const dots = groups.flatMap((group) => group.dots);
  if (dots.length < LEAST_DOTS)
    c.fail('data.groups', `at least ${LEAST_DOTS} dots in all (got ${dots.length})`);
  else if (dots.length > MOST_DOTS)
    c.fail(
      'data.groups',
      `at most ${MOST_DOTS} dots in all (got ${dots.length}). Narrow the question, or use box-plot or heatmap. Don't send a sample of the dots`,
    );
  // Values that differ only by float noise are one value, as they are when drawn.
  else if (trend && dots.every(([x]) => cleanNumber(x) === cleanNumber(dots[0]![0])))
    c.fail(
      'data.trend',
      'every dot has the same x, so there is no trend to draw. Set trend to false',
    );
}

function checkNames(names: readonly Name[], groups: readonly Group[], c: Checker) {
  const named = new Set<string>();
  names.forEach(({ group, dot }, i) => {
    const found = groups.find((g) => g.name === group);
    if (found === undefined) {
      c.fail(`data.names[${i}].group`, `no group called '${group}'`);
      return;
    }
    const count = found.dots.length;
    if (dot > count) {
      c.fail(`data.names[${i}].dot`, `'${group}' has ${count} ${count === 1 ? 'dot' : 'dots'}`);
      return;
    }
    const key = JSON.stringify([group, dot]);
    if (named.has(key)) c.fail(`data.names[${i}]`, 'this dot already has a name');
    named.add(key);
  });
}

// Every text the picture draws, so their fonts are loaded before anything is measured.
function textsOf(data: ScatterData): string[] {
  const dots = dotsOf(data);
  return [
    yTitleOf(data),
    xTitleOf(data),
    TREND,
    ...data.groups.flatMap((g) => [g.name, countWords(g.dots.length)]),
    ...(data.names ?? []).map((n) => n.label),
    // The x axis may take fewer ticks than asked for, so the words of every count it may try.
    ...[1, 2, 3, 4, 6].flatMap((count) => [
      ...axisOf(
        dots.map(([x]) => x),
        count,
      ).words,
      ...axisOf(
        dots.map(([, y]) => y),
        count,
      ).words,
    ]),
  ];
}

type PlotProps = {
  data: ScatterData;
  width: number;
  height: number;
  layout: ScatterLayout;
  t: DrawTokens;
};

function Plot({ data, width, height, layout, t }: PlotProps) {
  const c = coloursOf(t);
  const cutId = useId();
  const { left, right, bottom, x, y, atX, atY, trend } = layout;
  const lit = data.groups.map((g) => g.highlight === true);
  // The highlighted group lies on the others, and a named dot on everything, so its ring is round its own mark.
  const rank = (group: number, dot: number) =>
    layout.names.some((n) => n.group === group && n.dot === dot) ? 2 : lit[group] ? 1 : 0;
  const marks = data.groups
    .flatMap((g, group) => g.dots.map(([vx, vy], dot) => ({ group, dot, vx, vy })))
    .sort((a, b) => rank(a.group, a.dot) - rank(b.group, b.dot));
  const halo = {
    stroke: c.card,
    strokeWidth: 8,
    strokeLinejoin: 'round',
    paintOrder: 'stroke',
  } as const;
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ display: 'block' }}
    >
      <rect width={width} height={height} fill={c.card} />
      {y.ticks.values.map((value, i) => (
        <g key={value}>
          <line
            data-grid=""
            x1={left}
            x2={right}
            y1={atY(value)}
            y2={atY(value)}
            stroke={c.grid}
            strokeWidth={value === 0 ? 2 : 1.5}
          />
          <text
            data-tick="y"
            x={left - 24}
            y={atY(value) + 9}
            textAnchor="end"
            fontSize={SIZE.tick}
            fill={c.tickText}
          >
            {y.words[i]}
          </text>
        </g>
      ))}
      {x.ticks.values.map((value, i) => (
        <text
          key={value}
          data-tick="x"
          x={atX(value)}
          y={bottom + TICK_BELOW}
          textAnchor="middle"
          fontSize={SIZE.tick}
          fill={c.tickText}
        >
          {x.words[i]}
        </text>
      ))}
      <g fontSize={SIZE.axis} fontWeight={600} fill={c.nameText}>
        <text x={layout.yTitle.x} y={layout.yTitle.y}>
          {yTitleOf(data)}
        </text>
        <text x={layout.xTitle.x} y={layout.xTitle.y} textAnchor={layout.xTitle.anchor}>
          {xTitleOf(data)}
        </text>
      </g>
      {layout.legend.map((item) => {
        const group = data.groups[item.group]!;
        return (
          <g key={item.group} data-legend={item.group} fontSize={SIZE.legend}>
            <g transform={`translate(${item.x} ${item.y})`}>
              <Mark shape={SHAPES[item.group]!} lit={lit[item.group]!} c={c} />
            </g>
            <text
              x={item.nameX}
              y={item.y + 9}
              fontWeight={lit[item.group] ? 700 : 600}
              fill={lit[item.group] ? c.litText : c.nameText}
            >
              {group.name}
            </text>
            <text x={item.countX} y={item.y + 9} fill={c.tickText}>
              {countWords(group.dots.length)}
            </text>
          </g>
        );
      })}
      {marks.map(({ group, dot, vx, vy }) => (
        <g
          key={`${group}-${dot}`}
          data-dot={dot}
          data-group={group}
          data-shape={SHAPES[group]}
          transform={`translate(${atX(vx)} ${atY(vy)})`}
        >
          <Mark shape={SHAPES[group]!} lit={lit[group]!} c={c} />
        </g>
      ))}
      {/* The halo goes round each letter of a name; this cuts the trend in the spaces between words too, where it would
          look like a full stop. It cuts the line only, so no more dots are hidden. */}
      {trend && (
        <>
          <mask id={cutId} maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
            <rect width={width} height={height} fill="white" />
            {layout.names.map((n) => (
              <rect
                key={n.label + n.group + n.dot}
                data-cut=""
                x={n.box.left + 4}
                y={n.y - 19}
                width={n.box.right - n.box.left - 8}
                height={22}
                fill="black"
              />
            ))}
          </mask>
          <line
            data-trend=""
            {...trend.line}
            mask={`url(#${cutId})`}
            stroke={c.trend}
            strokeWidth={4}
            strokeDasharray="1 11"
            strokeLinecap="round"
          />
        </>
      )}
      {layout.names.map((n) => (
        <circle
          key={n.label + n.group + n.dot}
          data-ring=""
          cx={n.ring.x}
          cy={n.ring.y}
          r={RING}
          fill="none"
          stroke={c.ring}
          strokeWidth={3}
        />
      ))}
      <g fontSize={SIZE.name} fontWeight={600} fill={c.nameText}>
        {layout.names.map((n) => (
          <text
            key={n.label + n.group + n.dot}
            data-name={n.side}
            x={n.x}
            y={n.y}
            textAnchor={n.anchor}
            {...halo}
          >
            {n.label}
          </text>
        ))}
        {trend && (
          <text x={trend.word.x} y={trend.word.y} textAnchor={trend.word.anchor} {...halo}>
            {TREND}
          </text>
        )}
      </g>
    </svg>
  );
}

function Draw({ data, width, height, tone }: DrawProps<ScatterData>) {
  const ref = useRef<HTMLElement>(null);
  const t = useDrawTokens(ref, tone);
  const fonts = usePictureFonts(t, textsOf(data), [400, 600, 700]);
  const laid =
    t && fonts.state === 'ready'
      ? layoutScatter(data, width, height, (text, size, weight) =>
          textWidth(text, t.fontBody, size, weight),
        )
      : undefined;
  return (
    <figure
      ref={ref}
      aria-label={`Scatter: ${data.y} by ${data.x}`}
      className="m-0"
      style={{ width, height, position: 'relative', fontFamily: 'var(--sw-font-body)' }}
    >
      {t && laid && 'layout' in laid ? (
        <Plot data={data} width={width} height={height} layout={laid.layout} t={t} />
      ) : laid && 'refused' in laid ? (
        <div data-drawing="failed" data-drawing-error={laid.refused} style={{ width, height }} />
      ) : (
        <PictureWait state={fonts} width={width} height={height} />
      )}
      <figcaption style={VISUALLY_HIDDEN}>{wordsOf(data)}</figcaption>
    </figure>
  );
}

export const kind: PictureKind<ScatterData> = {
  name: 'scatter',
  check(data, c) {
    const found: { group: Group; path: string }[] = [];
    let groups: Group[] | undefined;
    let names: Name[] | undefined;
    let trend: boolean | undefined;

    const number = c.number(-LIMIT, LIMIT);
    const dot = c.list(2, 2, number) as Rule<[number, number]>;
    const group = c.object({
      name: c.text(20),
      highlight: c.optional(c.bool),
      // No limit of its own: the 300 is for all groups together, and has its own words.
      dots: c.list(1, Number.MAX_SAFE_INTEGER, dot),
    });
    const name = c.object({
      group: c.text(20),
      dot: c.whole(1, Number.MAX_SAFE_INTEGER),
      label: c.text(24),
    });
    const rule = c.object({
      x: c.text(40),
      y: c.text(40),
      groups: afterRead(
        c.list(
          1,
          3,
          afterRead(group, (read, path) => found.push({ group: read, path })),
        ),
        (read) => (groups = read),
      ),
      names: c.optional(afterRead(c.list(1, 5, name), (read) => (names = read))),
      trend: c.optional(afterRead(c.bool, (read) => (trend = read))),
    });
    const read = c.run(rule, data);

    checkGroups(found, c);
    // An empty list has already been refused as one.
    if (groups !== undefined && groups.length > 0) {
      checkDots(groups, trend ?? true, c);
      if (names !== undefined) checkNames(names, groups, c);
    }
    return read !== undefined && c.ok() ? read : undefined;
  },
  Draw,
};
