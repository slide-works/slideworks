import { asGiven } from '../timeShared';
import type { TraceData } from './types';

export const endOf = (data: TraceData) =>
  Math.max(...data.spans.map((s) => s.start + s.duration));

// The data in words: every span in order with its start, length, parent and kind, then the comparison.
export function inWords(data: TraceData): string {
  const u = data.unit;
  const spans = data.spans.map(
    (s, i) =>
      `Span ${i + 1}: ${s.name}, kind ${s.kind ?? 'normal'}, starts at ${asGiven(s.start)} ${u}, lasts ${asGiven(s.duration)} ${u}${s.parent === undefined ? ', no parent' : `, parent ${s.parent}`}.`,
  );
  const compare =
    data.compare === undefined
      ? ''
      : ` Comparison: ${data.compare.label} took ${asGiven(data.compare.total)} ${u} in total; this trace ends at ${asGiven(endOf(data))} ${u}.`;
  return `Trace of ${data.spans.length} spans in ${u === 'ms' ? 'milliseconds' : 'seconds'}. ${spans.join(' ')}${compare}`;
}
