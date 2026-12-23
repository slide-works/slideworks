import { test, expect } from '@playwright/experimental-ct-react';
import { FitProbe } from '../test-support/FitProbe';

// Saved with ECharts' SVG renderer outside the repo: rotated and moved labels, and clip shapes. Read in the test
// process, which runs in Node, and handed to the page as text.
interface Fs {
  readFileSync(path: string, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');
const saved = (name: string) =>
  fs.readFileSync(`src/test-support/fixtures/pictures/${name}.svg.txt`, 'utf8');
const fitting = saved('echarts-fits');
const pastEdge = saved('echarts-label-past-edge');

const sentence = (text: string) =>
  `Too much for this picture: "${text}" doesn't fit. Use fewer or shorter entries, or a larger slot.`;

test('fits accepts a drawing whose text, size and cards are all inside', async ({ mount }) => {
  const component = await mount(
    <FitProbe width={400} height={200}>
      <div
        data-fit="card"
        style={{ position: 'absolute', left: 10, top: 10, width: 200, height: 60 }}
      >
        <span style={{ fontSize: 24 }}>Harbour</span>
      </div>
      <svg width={400} height={100} style={{ position: 'absolute', top: 100 }}>
        <text x={10} y={50} fontSize={22}>
          Northwind
        </text>
      </svg>
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute('data-result', 'fits');
});

test('fits refuses HTML text that runs past the edge', async ({ mount }) => {
  const label = 'A label that is far too long for the box';
  const component = await mount(
    <FitProbe width={400} height={200}>
      <div style={{ position: 'absolute', left: 250, fontSize: 24, whiteSpace: 'nowrap' }}>
        {label}
      </div>
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute(
    'data-result',
    sentence(label.slice(0, 30)),
  );
});

test('fits refuses HTML text cut by a clipping parent that is itself inside the picture', async ({
  mount,
}) => {
  const label = 'Clipped by the narrow box';
  const component = await mount(
    <FitProbe width={400} height={200}>
      <div style={{ width: 100, overflow: 'hidden', whiteSpace: 'nowrap' }}>
        <span style={{ fontSize: 24 }}>{label}</span>
      </div>
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute('data-result', sentence(label));
});

test('fits refuses SVG text that runs past the edge', async ({ mount }) => {
  const label = 'Checkout speed over the edge';
  const component = await mount(
    <FitProbe width={400} height={200}>
      <svg width={400} height={200} style={{ overflow: 'visible' }}>
        <text x={300} y={100} fontSize={24}>
          {label}
        </text>
      </svg>
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute('data-result', sentence(label));
});

test('fits refuses SVG text in a group scaled to half, which draws 22 px as 11 px', async ({
  mount,
}) => {
  const component = await mount(
    <FitProbe width={400} height={200}>
      <svg width={400} height={200}>
        <g transform="scale(0.5)">
          <text x={20} y={100} fontSize={22}>
            Tiny
          </text>
        </g>
      </svg>
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute('data-result', sentence('Tiny'));
});

test('fits refuses a data-fit card that runs past the edge', async ({ mount }) => {
  const component = await mount(
    <FitProbe width={400} height={200}>
      <div
        data-fit="Harbour card"
        style={{ position: 'absolute', left: 300, top: 20, width: 200, height: 60 }}
      />
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute(
    'data-result',
    sentence('Harbour card'),
  );
});

test('fits accepts a chart with rotated and moved labels and clip shapes that fits', async ({
  mount,
}) => {
  const component = await mount(<FitProbe width={800} height={360} svg={fitting} />);
  await expect(component.getByTestId('fit-root')).toHaveAttribute('data-result', 'fits');
});

test('fits refuses a chart whose moved end label runs past the edge', async ({ mount }) => {
  const component = await mount(<FitProbe width={800} height={360} svg={pastEdge} />);
  await expect(component.getByTestId('fit-root')).toHaveAttribute(
    'data-result',
    sentence('Checkout speed'),
  );
});
