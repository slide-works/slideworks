import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { EChartsOption } from 'echarts';
import type { DrawingState, Tone } from './types';
import { withinFontLimit } from '../look/fontsSettled';
import { readDrawTokens, type DrawTokens } from './tokens';

type Drawn = { key: string; state: DrawingState; error?: string };

// The weights the chart base sets text in (chartBase.ts): axis 400, labels 500, names 600, values 700.
const FONT_WEIGHTS = [400, 500, 600, 700];

// Every string an option holds, with the chart's accessible name: the text the chart may draw. A face is split into files
// by script, and a file downloads only when text needs it, so the load below asks with this text and waits for the files
// the letters need, not only the Latin ones.
function textOf(value: unknown, into: string[] = []): string[] {
  if (typeof value === 'string') into.push(value);
  else if (Array.isArray(value)) for (const item of value) textOf(item, into);
  else if (value !== null && typeof value === 'object')
    for (const item of Object.values(value)) textOf(item, into);
  return into;
}

// Loads the body and head faces in the weights the base uses, for the text the chart draws, so zrender measures the text
// in them. It keeps a measured width per font for the life of the page, so a face that arrives after the first setOption
// is never measured again. A face that fails to load is drawn in the fallback, and one that never answers is left after
// FONT_WAIT_MS (fontsSettled.ts): the chart goes on either way.
async function chartFontsLoaded(t: DrawTokens, text: string): Promise<void> {
  await withinFontLimit(
    Promise.allSettled(
      [t.fontBody, t.fontHead].flatMap((family) =>
        FONT_WEIGHTS.map((weight) => document.fonts.load(`${weight} 16px ${family}`, text)),
      ),
    ),
  );
}

// An ECharts chart in the house look (SW-1630 C4): the SVG renderer, no animation, ECharts loaded by dynamic import.
// `option` gets the tokens read from the element, so the chart takes its colours and fonts from the deck's palette.
// `label` is the chart's accessible name; say its data in it. data-drawing is pending from the first render, then done,
// or failed with data-drawing-error. `tone` picks the dark surface's colours (default light).
// The chart is drawn again when `width`, `height`, `tone` or a token of the look change, and goes back to pending until
// it is. `option` is read when the chart is drawn, so a new function with the same meaning (an inline one) draws
// nothing again. New data at the same size and tone is not noticed either: a caller whose data can change passes a `key`
// made from it, such as key={JSON.stringify(data)}, and the chart is made again.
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
  // The tokens in force on the element, read after every render and kept only when they differ, so a look that changes
  // around a mounted chart draws it again. A token that cannot be read becomes the chart's own failure below.
  const [look, setLook] = useState<string>();
  useLayoutEffect(() => {
    if (!ref.current) return;
    let next: string;
    try {
      next = JSON.stringify(readDrawTokens(ref.current, tone));
    } catch (error) {
      next = `error:${error instanceof Error ? error.message : String(error)}`;
    }
    setLook((previous) => (previous === next ? previous : next));
  });
  const key = `${tone}\n${width}\n${height}\n${look}`;

  useEffect(() => {
    const element = ref.current;
    if (!element || look === undefined) return;
    let current = true;
    let dispose: (() => void) | undefined;
    (async () => {
      const tokens = readDrawTokens(element, tone);
      const built = latest.current(tokens);
      const text = [...textOf(built), label].join(' ');
      const [{ init }] = await Promise.all([
        import('./echartsParts'),
        chartFontsLoaded(tokens, text),
      ]);
      if (!current) return;
      const chart = init(element, null, { renderer: 'svg', width, height });
      dispose = () => chart.dispose();
      chart.setOption({ ...built, animation: false });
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
      // The chart on the page is gone: a size or tone that changes back must not find an old "done" and say it is drawn.
      setDrawn(undefined);
    };
  }, [key, width, height, tone, look, label]);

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
