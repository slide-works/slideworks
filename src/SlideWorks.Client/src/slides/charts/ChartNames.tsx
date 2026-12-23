import { SWATCH, wrapName } from './names';
import { FONT } from './geometry';
import styles from './ChartNames.module.css';

export type PlotName = {
  // The left edge of the name (after its swatch, if any) and the middle of its first line.
  x: number;
  y: number;
  name: string;
  tone: 'accent' | 'quiet';
  // A swatch in front, for names beside columns, where a name next to a bar could be read as naming its neighbour.
  swatch?: string;
  dashed?: boolean;
};

type ChartNamesProps = { names: PlotName[] };

// Names written on the plot, in place of a legend: a name is the colour of what it names.
export function ChartNames({ names }: ChartNamesProps) {
  return (
    <g>
      {names.map((n, i) => {
        const lines = wrapName(n.name);
        const first = n.y - ((lines.length - 1) * FONT * 1.2) / 2;
        const textX = n.x + (n.swatch !== undefined ? SWATCH + 10 : 0);
        return (
          <g key={i} data-testid="chart-name" data-name={n.name}>
            {n.swatch !== undefined ? (
              <rect
                x={n.x}
                y={n.y - SWATCH / 2}
                width={SWATCH}
                height={SWATCH}
                rx={4}
                style={{ fill: n.swatch }}
              />
            ) : null}
            <text
              className={n.tone === 'accent' ? styles.accent : styles.quiet}
              x={textX}
              y={first + FONT * 0.35}
            >
              {lines.map((line, j) => (
                <tspan key={j} x={textX} dy={j === 0 ? 0 : FONT * 1.2}>
                  {line}
                </tspan>
              ))}
            </text>
          </g>
        );
      })}
    </g>
  );
}
