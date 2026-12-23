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

test('fits refuses text cut by the element that holds it, with an ellipsis', async ({ mount }) => {
  const label = 'Truncated with an ellipsis';
  const component = await mount(
    <FitProbe width={400} height={200}>
      <div
        style={{
          width: 100,
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: 'ellipsis',
          fontSize: 24,
        }}
      >
        {label}
      </div>
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute('data-result', sentence(label));
});

test('fits refuses wrapped text cut by the box that holds it', async ({ mount }) => {
  const label = 'Wrapped text that needs more lines than the box has room for';
  const component = await mount(
    <FitProbe width={400} height={200}>
      <div style={{ width: 200, height: 30, overflow: 'hidden', fontSize: 24 }}>{label}</div>
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute(
    'data-result',
    sentence(label.slice(0, 30)),
  );
});

test('fits accepts narrow labels at 20 px and 21 px, which offsetWidth rounds', async ({
  mount,
}) => {
  const component = await mount(
    <FitProbe width={400} height={200}>
      {['ll', '1.4k', 'Sep', 'Q3'].map((label, index) => (
        <span
          key={label}
          style={{ position: 'absolute', left: 10 + index * 80, top: 10, fontSize: 20 }}
        >
          {label}
        </span>
      ))}
      <span style={{ position: 'absolute', left: 10, top: 80, fontSize: 21 }}>i</span>
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute('data-result', 'fits');
});

test('fits accepts HTML text turned 90 degrees', async ({ mount }) => {
  const component = await mount(
    <FitProbe width={400} height={200}>
      <div
        style={{
          position: 'absolute',
          left: 100,
          top: 60,
          fontSize: 24,
          whiteSpace: 'nowrap',
          transform: 'rotate(-90deg)',
        }}
      >
        Revenue
      </div>
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute('data-result', 'fits');
});

test('fits accepts big text scaled down to 20 px and refuses text scaled below it', async ({
  mount,
}) => {
  const enough = await mount(
    <FitProbe width={400} height={200}>
      <div style={{ fontSize: 40, transform: 'scale(0.5)', transformOrigin: 'top left' }}>
        Enough
      </div>
    </FitProbe>,
  );
  await expect(enough.getByTestId('fit-root')).toHaveAttribute('data-result', 'fits');
  await enough.unmount();
  const small = await mount(
    <FitProbe width={400} height={200}>
      <div style={{ fontSize: 30, transform: 'scale(0.5)', transformOrigin: 'top left' }}>
        Shrunk
      </div>
    </FitProbe>,
  );
  await expect(small.getByTestId('fit-root')).toHaveAttribute('data-result', sentence('Shrunk'));
});

test('fits skips text that is only there for screen readers', async ({ mount }) => {
  const component = await mount(
    <FitProbe width={400} height={200}>
      <span style={{ fontSize: 24 }}>Harbour</span>
      <p
        style={{
          position: 'absolute',
          width: 1,
          height: 1,
          margin: -1,
          padding: 0,
          overflow: 'hidden',
          clip: 'rect(0, 0, 0, 0)',
          whiteSpace: 'nowrap',
          fontSize: 24,
        }}
      >
        Checkout speed rose from 2.1 seconds to 1.4 seconds between January and September
      </p>
      <table
        style={{
          position: 'absolute',
          width: 1,
          height: 1,
          overflow: 'hidden',
          clipPath: 'inset(50%)',
          fontSize: 24,
        }}
      >
        <tbody>
          <tr>
            <td>A cell with words that would run well past the picture's edge</td>
          </tr>
        </tbody>
      </table>
      <span style={{ visibility: 'hidden', fontSize: 12 }}>Not drawn</span>
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute('data-result', 'fits');
});

const longValue = 'A value that takes all the room in its row';

test('fits refuses a label squeezed to no width beside a long value', async ({ mount }) => {
  const component = await mount(
    <FitProbe width={700} height={200}>
      <div style={{ display: 'flex', width: 300, fontSize: 24 }}>
        <span
          style={{
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          Orders
        </span>
        <span style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>{longValue}</span>
      </div>
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute(
    'data-result',
    sentence('Orders'),
  );
});

test('fits refuses text in a grid row that collapsed to no height', async ({ mount }) => {
  const component = await mount(
    <FitProbe width={400} height={200}>
      <div style={{ display: 'grid', gridTemplateRows: '0fr', width: 300 }}>
        <div style={{ overflow: 'hidden', minHeight: 0 }}>
          <span style={{ fontSize: 24 }}>Closed row</span>
        </div>
      </div>
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute(
    'data-result',
    sentence('Closed row'),
  );
});

test('fits refuses a label inside a bar that is 0% wide', async ({ mount }) => {
  const component = await mount(
    <FitProbe width={400} height={200}>
      <div style={{ width: 300 }}>
        <div style={{ width: '0%', height: 30, overflow: 'hidden' }}>
          <span style={{ fontSize: 24, whiteSpace: 'nowrap' }}>0 orders</span>
        </div>
      </div>
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute(
    'data-result',
    sentence('0 orders'),
  );
});

test('fits measures text under a clip-path that still shows half of it', async ({ mount }) => {
  const label = 'Half of this sentence is still drawn and it runs far past the edge';
  const component = await mount(
    <FitProbe width={400} height={200}>
      <p style={{ fontSize: 24, whiteSpace: 'nowrap', clipPath: 'inset(50% 0 0 0)' }}>{label}</p>
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute(
    'data-result',
    sentence(label.slice(0, 30)),
  );
});

test('fits skips text under a clip-path that leaves nothing, in either direction', async ({
  mount,
}) => {
  const component = await mount(
    <FitProbe width={400} height={200}>
      <p style={{ fontSize: 24, whiteSpace: 'nowrap', clipPath: 'inset(0 50%)' }}>
        Clipped away sideways and well past the edge of the picture
      </p>
      <p style={{ fontSize: 24, whiteSpace: 'nowrap', clipPath: 'inset(50% 0)' }}>
        Clipped away from above and below and well past the edge
      </p>
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute('data-result', 'fits');
});

test('fits refuses text squashed by scaleY, by a two-value scale and by zoom', async ({
  mount,
}) => {
  const shrunk = [
    { name: 'Flat', style: { transform: 'scaleY(0.5)' } },
    { name: 'Squat', style: { scale: '1 0.5' } },
    { name: 'Zoomed', style: { zoom: 0.5 } },
  ];
  for (const { name, style } of shrunk) {
    const component = await mount(
      <FitProbe width={400} height={200}>
        <div style={{ fontSize: 30, transformOrigin: 'top left', ...style }}>{name}</div>
      </FitProbe>,
    );
    await expect(component.getByTestId('fit-root')).toHaveAttribute('data-result', sentence(name));
    await component.unmount();
  }
});

test('fits reads the size of SVG text from the tspan that holds it', async ({ mount }) => {
  const small = await mount(
    <FitProbe width={400} height={100}>
      <svg width={400} height={100}>
        <text x={10} y={50} fontSize={24}>
          <tspan fontSize={12}>Small</tspan>
        </text>
      </svg>
    </FitProbe>,
  );
  await expect(small.getByTestId('fit-root')).toHaveAttribute('data-result', sentence('Small'));
  await small.unmount();
  const big = await mount(
    <FitProbe width={400} height={100}>
      <svg width={400} height={100}>
        <text x={10} y={50}>
          <tspan fontSize={24}>Large</tspan>
        </text>
      </svg>
    </FitProbe>,
  );
  await expect(big.getByTestId('fit-root')).toHaveAttribute('data-result', 'fits');
});

test('fits measures a visible child of a visibility hidden parent', async ({ mount }) => {
  const label = 'Shown although its parent is hidden, and it runs past the edge';
  const component = await mount(
    <FitProbe width={400} height={200}>
      <div style={{ visibility: 'hidden' }}>
        <span style={{ visibility: 'visible', fontSize: 24, whiteSpace: 'nowrap' }}>{label}</span>
      </div>
    </FitProbe>,
  );
  await expect(component.getByTestId('fit-root')).toHaveAttribute(
    'data-result',
    sentence(label.slice(0, 30)),
  );
});

test('fits skips text at opacity 0 and measures text that is only faint', async ({ mount }) => {
  const label = 'Faint but drawn, and far too long for the picture here';
  const gone = await mount(
    <FitProbe width={400} height={200}>
      <div style={{ opacity: 0 }}>
        <span style={{ fontSize: 24, whiteSpace: 'nowrap' }}>{label}</span>
      </div>
    </FitProbe>,
  );
  await expect(gone.getByTestId('fit-root')).toHaveAttribute('data-result', 'fits');
  await gone.unmount();
  const faint = await mount(
    <FitProbe width={400} height={200}>
      <div style={{ opacity: 0.2 }}>
        <span style={{ fontSize: 24, whiteSpace: 'nowrap' }}>{label}</span>
      </div>
    </FitProbe>,
  );
  await expect(faint.getByTestId('fit-root')).toHaveAttribute(
    'data-result',
    sentence(label.slice(0, 30)),
  );
});
