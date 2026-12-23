import { useEffect, useRef, useState } from 'react';
import type { EChartsOption } from 'echarts';
import type { DrawingState, Tone } from './types';
import { readDrawTokens, type DrawTokens } from './tokens';

type Drawn = { option: unknown; state: DrawingState; error?: string };

// An ECharts chart in the house look (SW-1630 C4): the SVG renderer, no animation, ECharts loaded by dynamic import.
// `option` gets the tokens read from the element, so the chart takes its colours and fonts from the deck's palette.
// `label` is the chart's accessible name; say its data in it. data-drawing is pending from the first render, then done,
// or failed with data-drawing-error. `tone` picks the dark surface's colours (default light).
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
  const [drawn, setDrawn] = useState<Drawn>();

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let current = true;
    let dispose: (() => void) | undefined;
    import('./echartsParts')
      .then(({ init }) => {
        if (!current) return;
        const chart = init(element, null, { renderer: 'svg', width, height });
        dispose = () => chart.dispose();
        chart.setOption({ ...option(readDrawTokens(element, tone)), animation: false });
        setDrawn({ option, state: 'done' });
      })
      .catch((error: unknown) => {
        if (current) {
          setDrawn({
            option,
            state: 'failed',
            error: error instanceof Error ? error.message : String(error),
          });
        }
      });
    return () => {
      current = false;
      dispose?.();
    };
  }, [option, width, height, tone]);

  const ready = drawn?.option === option ? drawn : undefined;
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
