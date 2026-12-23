import type { ChartSlots } from '../slots';
import { stackTotal } from './scale';

type Described = Pick<
  ChartSlots,
  'kind' | 'xLabels' | 'series' | 'yUnit' | 'marker' | 'highlight' | 'compare'
>;

const NUMBER = new Intl.NumberFormat('en', { maximumFractionDigits: 20 });

// The chart's accessible name: its kind and its series.
export function chartTitle({ kind, series }: Described): string {
  const form = kind === 'bar' ? 'Bar' : kind === 'stacked' ? 'Stacked column' : 'Line';
  return `${form} chart: ${series.map((s) => s.name).join(', ')}`;
}

// The chart's data in plain text for a screen reader: each series' values
// against the x labels, the y unit and the marker.
export function chartDescription({
  kind,
  xLabels,
  series,
  yUnit,
  marker,
  highlight,
  compare,
}: Described): string {
  const unit = yUnit !== undefined ? ` (${yUnit})` : '';
  const lines = series.map(
    (s) =>
      `${s.name}${unit}: ${s.values.map((v, i) => `${xLabels[i]} ${NUMBER.format(v)}`).join(', ')}.`,
  );
  if (highlight !== undefined) lines.push(`Highlighted: ${series[highlight - 1]!.name}.`);
  if (compare !== undefined)
    lines.push(
      `Compared with ${compare.name}${unit}: ${compare.values.map((v, i) => `${xLabels[i]} ${NUMBER.format(v)}`).join(', ')}.`,
    );
  if (kind === 'stacked') {
    const total = (i: number) => stackTotal(series, i);
    const first = 0;
    const last = xLabels.length - 1;
    lines.push(
      `Total${unit}: ${xLabels[first]} ${NUMBER.format(total(first))}, ${xLabels[last]} ${NUMBER.format(total(last))}.`,
    );
  }
  if (marker !== undefined)
    lines.push(`Marker "${marker.label}" ${markerPlace(xLabels, marker.x)}.`);
  return lines.join(' ');
}

// x is 1-based on the labels: 3 is at the third, 3.5 between the third and fourth.
function markerPlace(xLabels: string[], x: number): string {
  const before = Math.floor(x);
  if (before === x) return `at ${xLabels[x - 1]}`;
  if (before < 1) return `before ${xLabels[0]}`;
  if (before >= xLabels.length) return `after ${xLabels[xLabels.length - 1]}`;
  return `between ${xLabels[before - 1]} and ${xLabels[before]}`;
}
