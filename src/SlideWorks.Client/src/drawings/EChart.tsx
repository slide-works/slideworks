import { useEffect, useRef, useState } from 'react';
import type { EChartsOption } from 'echarts';
import type { DrawingState, Tone } from './types';
import { readDrawTokens, type DrawTokens } from './tokens';

type Drawn = { key: string; state: DrawingState; error?: string };

// The weights the chart base sets text in (chartBase.ts): axis 400, labels 500, names 600, values 700.
const FONT_WEIGHTS = [400, 500, 600, 700];

// Loads the body and head faces in the weights the base uses, so zrender measures the text in them. It keeps a measured
// width per font for the life of the page, so a face that arrives after the first setOption is never measured again.
// A face that fails to load is drawn in the fallback: the chart goes on.
async function chartFontsLoaded(t: DrawTokens): Promise<void> {
  await Promise.allSettled(
    [t.fontBody, t.fontHead].flatMap((family) =>
      FONT_WEIGHTS.map((weight) => document.fonts.load(`${weight} 16px ${family}`)),
    ),
  );
}

// An ECharts chart in the house look (SW-1630 C4): the SVG renderer, no animation, ECharts loaded by dynamic import.
// `option` gets the tokens read from the element, so the chart takes its colours and fonts from the deck's palette.
// `label` is the chart's accessible name; say its data in it. data-drawing is pending from the first render, then done,
// or failed with data-drawing-error. `tone` picks the dark surface's colours (default light).
// The chart is drawn again when `width`, `height` or `tone` change, and goes back to pending until it is. `option` is
// read when the chart is drawn, so a new function with the same meaning (an inline one) draws nothing again.
export function EChart({
  option,
  width,
  height,
  label,
  tone = 'light',
}: {
  option: (t: DrawTokens) => EChartsOption;
  width: number;
  height: number;
  label: string;
  tone?: Tone;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef(option);
  useEffect(() => {
    latest.current = option;
  });
  const [drawn, setDrawn] = useState<Drawn>();
  const key = `${tone}\n${width}\n${height}`;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let current = true;
    let dispose: (() => void) | undefined;
    (async () => {
      const tokens = readDrawTokens(element, tone);
      const [{ init }] = await Promise.all([import('./echartsParts'), chartFontsLoaded(tokens)]);
      if (!current) return;
      const chart = init(element, null, { renderer: 'svg', width, height });
      dispose = () => chart.dispose();
      chart.setOption({ ...latest.current(tokens), animation: false });
      setDrawn({ key, state: 'done' });
    })().catch((error: unknown) => {
      if (current) {
        setDrawn({
          key,
          state: 'failed',
          error: error instanceof Error ? error.message : String(error),
        });
      }
    });
    return () => {
      current = false;
      dispose?.();
    };
  }, [key, width, height, tone]);

  const ready = drawn?.key === key ? drawn : undefined;
  return (
    <div
      ref={ref}
      role="img"
      aria-label={label}
      data-testid="echart"
      data-drawing={ready?.state ?? 'pending'}
      data-drawing-error={ready?.error}
      style={{ width, height }}
    />
  );
}
