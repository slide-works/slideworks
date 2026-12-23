export const SPAN_KINDS = ['normal', 'slow', 'error'] as const;
export type SpanKind = (typeof SPAN_KINDS)[number];
export type Span = {
  name: string;
  start: number;
  duration: number;
  parent?: string;
  kind?: SpanKind;
};
export type TraceData = {
  unit: 'ms' | 's';
  spans: Span[];
  compare?: { label: string; total: number };
};

// The word written beside a span that is not normal, so colour never carries the meaning alone.
export const FLAG_WORD = { slow: 'slow', error: 'error' } as const;
