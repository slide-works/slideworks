import { useState, type CSSProperties } from 'react';
import type { EChartsOption } from 'echarts';
import { EChart } from './EChart';
import {
  LABEL_TEXT,
  VALUE_TEXT,
  areaStyle,
  baseOption,
  categoryAxis,
  endDot,
  lineStyle,
  valueAxis,
} from './chartBase';
import { fontOf, type DrawTokens } from './tokens';
import type { Tone } from './types';

// Spec-only support: component tests can't pass a function across the page boundary, so the chart's option is built here.
const MONTHS = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MIGRATED = [12, 19, 31, 44, 58, 71];
const PLAN = [15, 28, 41, 54, 67, 80];

function lineOption(t: DrawTokens, planName = 'Plan'): EChartsOption {
  const end = (value: number, name: string, colour: string, weight: number) => ({
    show: true,
    distance: 26,
    formatter: `{v|${value}%}{n|${name}}`,
    rich: {
      v: { ...fontOf(t), fontSize: VALUE_TEXT, fontWeight: weight, color: colour },
      n: {
        ...fontOf(t),
        fontSize: LABEL_TEXT,
        fontWeight: 600,
        color: colour,
        padding: [0, 0, 0, 12],
      },
    },
  });
  return {
    ...baseOption(t),
    grid: { left: 92, right: 290, top: 48, bottom: 76 },
    xAxis: { ...categoryAxis(t, MONTHS), boundaryGap: false },
    yAxis: { ...valueAxis(t, '{value}%'), max: 80, interval: 20 },
    series: [
      {
        type: 'line',
        data: PLAN,
        symbol: 'none',
        lineStyle: lineStyle(t, 'compare'),
        endLabel: end(80, planName, t.muted, 600),
      },
      {
        type: 'line',
        data: MIGRATED,
        symbol: 'circle',
        symbolSize: (_: number, params: { dataIndex: number }) => (params.dataIndex === 5 ? 26 : 0),
        lineStyle: lineStyle(t, 'main'),
        itemStyle: endDot(t),
        areaStyle: areaStyle(t),
        endLabel: end(71, 'Migrated', t.accent, 700),
      },
    ],
  };
}

const failingOption = (): EChartsOption => {
  throw new Error('the chart could not be built');
};

export function LineChartFixture({
  tone,
  width = 1600,
  height = 760,
  fails = false,
  planName,
}: {
  tone: Tone;
  width?: number;
  height?: number;
  fails?: boolean;
  planName?: string;
}) {
  return (
    <EChart
      option={fails ? failingOption : (t) => lineOption(t, planName)}
      width={width}
      height={height}
      tone={tone}
      label="Migration progress, July to December: 71% migrated against an 80% plan."
    />
  );
}

declare global {
  interface Window {
    optionCalls?: number;
  }
}

// Spec-only: a chart with buttons that change its width and re-render the parent with a fresh inline option, so a test
// can see when the chart is drawn again.
export function ResizableChartFixture() {
  const [width, setWidth] = useState(1600);
  const [renders, setRenders] = useState(0);
  const [plan, setPlan] = useState('Plan');
  return (
    <div>
      <button data-testid="wider" onClick={() => setWidth(1400)}>
        narrower
      </button>
      <button
        data-testid="slow"
        onClick={() => {
          setWidth(1400);
          setPlan('План');
        }}
      >
        slow
      </button>
      <button data-testid="back" onClick={() => setWidth(1600)}>
        back
      </button>
      <button data-testid="rerender" onClick={() => setRenders(renders + 1)}>
        rerender {renders}
      </button>
      <EChart
        option={(t) => {
          window.optionCalls = (window.optionCalls ?? 0) + 1;
          return lineOption(t, plan);
        }}
        width={width}
        height={760}
        tone="light"
        label="Migration progress."
      />
    </div>
  );
}

// Spec-only: a chart on a parent whose palette a button changes, as a deck's look does, with no change to the chart's own props.
const PLUM = { '--sw-accent': '#6d28d9', '--sw-ink': '#1a1033' } as CSSProperties;
export function RepaletteableChartFixture() {
  const [plum, setPlum] = useState(false);
  return (
    <div style={plum ? PLUM : undefined}>
      <button data-testid="plum" onClick={() => setPlum(true)}>
        plum
      </button>
      <LineChartFixture tone="light" />
    </div>
  );
}
