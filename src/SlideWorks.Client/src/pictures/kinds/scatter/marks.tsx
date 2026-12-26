import type { ScatterColours } from './colours';

export const SHAPES = ['circle', 'square', 'triangle'] as const;
export type Shape = (typeof SHAPES)[number];

// One dot of a group, centred on 0, 0. Each has an edge or a gap of the card's colour, so dots that lie on each other
// can still be counted.
export function Mark({ shape, lit, c }: { shape: Shape; lit: boolean; c: ScatterColours }) {
  const fill = lit ? c.lit : c.quiet;
  if (shape === 'circle')
    return <circle r={lit ? 10 : 9} fill={fill} stroke={c.card} strokeWidth={lit ? 2 : 1} />;
  if (shape === 'square')
    return (
      <rect
        x={-8}
        y={-8}
        width={16}
        height={16}
        rx={2}
        fill={fill}
        stroke={c.edge}
        strokeWidth={2}
      />
    );
  return (
    <path d="M0 -11l11 19h-22z" fill={lit ? c.lit : c.triangle} stroke={c.card} strokeWidth={1} />
  );
}
