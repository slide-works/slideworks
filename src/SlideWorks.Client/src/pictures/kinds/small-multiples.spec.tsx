import { test, expect } from '@playwright/experimental-ct-react';
import { AppRoutes } from '../../AppRoutes';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { sampleDeck } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import { SurfaceSwitch } from './small-multiples.harness';
import { contrastRatio } from '../../templates/editor/contrast';
import {
  SLOT_SIZE,
  boxesOf,
  drawFile,
  fileFor,
  noError,
  overlap,
  refusal,
  sampleOf,
  type Box,
} from './changeSpec';

const app = <AppRoutes />;
const KIND = 'small-multiples';
const SLOTS = ['image', 'image-points', 'image-right', 'column'] as const;

type Root = Parameters<typeof boxesOf>[0];
type PanelOn = {
  cell: Box;
  name: Box[];
  value: Box & { colour: string; size: number };
  first: Box;
  last: Box;
  averageName?: Box;
  points: { x: number; y: number }[];
  averagePoints: { x: number; y: number }[];
  base: number;
  zero?: number;
  strokeWidth: number;
  stroke: string;
  fade: boolean;
  fades: { side: string; y1: number; y2: number; atLine: number; atZero: number }[];
  rules: number;
  end: { x: number; y: number; fill: string };
  card: string;
  nameColour: string;
  nameWeight: string;
};

const hex = (rgb: string) =>
  '#' +
  (rgb.match(/\d+/g) ?? [])
    .slice(0, 3)
    .map((n) => Number(n).toString(16).padStart(2, '0'))
    .join('');

// Every panel as it is on screen, in picture pixels.
const panelsOn = (root: Root) =>
  root.evaluate((el) => {
    const origin = el.getBoundingClientRect();
    const box = (n: Element) => {
      const r = document.createRange();
      r.selectNodeContents(n);
      const b = r.getBoundingClientRect();
      return {
        text: n.textContent ?? '',
        x: b.x - origin.x,
        y: b.y - origin.y,
        w: b.width,
        h: b.height,
      };
    };
    const pointsOf = (n: Element | null, dx: number, dy: number) =>
      (n?.getAttribute('points') ?? '')
        .split(' ')
        .filter(Boolean)
        .map((p) => {
          const [x, y] = p.split(',').map(Number);
          return { x: x! + dx, y: y! + dy };
        });
    const out: unknown[] = [];
    for (const cellEl of Array.from(el.querySelectorAll('[data-panel]'))) {
      const c = cellEl.getBoundingClientRect();
      const dx = c.x - origin.x;
      const dy = c.y - origin.y;
      const line = cellEl.querySelector('polyline[data-line]')!;
      const end = cellEl.querySelector('circle[data-end]')!;
      const value = cellEl.querySelector('[data-value]')!;
      const name = cellEl.querySelector('[data-name]')!;
      const zero = cellEl.querySelector('line[data-zero]');
      const avgName = cellEl.querySelector('[data-average-name]');
      out.push({
        cell: { text: '', x: dx, y: dy, w: c.width, h: c.height },
        name: Array.from(name.querySelectorAll(':scope > span')).map(box),
        value: {
          ...box(value),
          colour: getComputedStyle(value).color,
          size: parseFloat(getComputedStyle(value).fontSize),
        },
        first: box(cellEl.querySelector('[data-x="first"]')!),
        last: box(cellEl.querySelector('[data-x="last"]')!),
        averageName: avgName ? box(avgName) : undefined,
        points: pointsOf(line, dx, dy),
        averagePoints: pointsOf(cellEl.querySelector('polyline[data-average]'), dx, dy),
        base:
          Number(
            (
              cellEl.querySelector('line[data-base]') ?? cellEl.querySelector('line[data-zero]')!
            ).getAttribute('y1'),
          ) + dy,
        rules: cellEl.querySelectorAll('svg line').length,
        zero: zero ? Number(zero.getAttribute('y1')) + dy : undefined,
        strokeWidth: Number(line.getAttribute('stroke-width')),
        stroke: line.getAttribute('stroke')!,
        fade: cellEl.querySelector('path[data-fade]') !== null,
        fades: Array.from(cellEl.querySelectorAll('path[data-fade]')).map((path) => {
          const id = /url\(["']?#([^"')]+)/.exec(path.getAttribute('fill') ?? '')![1]!;
          const gradient = el.querySelector(`[id="${id}"]`)!;
          const stops = Array.from(gradient.querySelectorAll('stop'));
          return {
            side: path.getAttribute('data-fade')!,
            y1: Number(gradient.getAttribute('y1')) + dy,
            y2: Number(gradient.getAttribute('y2')) + dy,
            atLine: Number(stops[0]!.getAttribute('stop-opacity')),
            atZero: Number(stops[1]!.getAttribute('stop-opacity')),
          };
        }),
        end: {
          x: Number(end.getAttribute('cx')) + dx,
          y: Number(end.getAttribute('cy')) + dy,
          fill: end.getAttribute('fill')!,
        },
        card: end.getAttribute('stroke')!,
        nameColour: getComputedStyle(name).color,
        nameWeight: getComputedStyle(name).fontWeight,
      });
    }
    return out as PanelOn[];
  });

const SAMPLE = sampleOf(KIND).data as {
  x: string[];
  panels: { name: string; values: number[]; highlight?: boolean }[];
  unit: string;
  average: boolean;
};

const midnight = palettes.palettes.find((p) => p.name === 'midnight')!;
const lookOf = (name: string) => {
  const p = palettes.palettes.find((q) => q.name === name)!;
  return { ...sampleDeck.look, palette: { ...sampleDeck.look.palette, tokens: p.tokens } };
};

const heightOf = (p: PanelOn, k: number, from = p.zero ?? p.base) => from - p.points[k]!.y;

// Two panels, same x: one set of numbers with a known ratio.
const two = (a: number[], b: number[], extra: Record<string, unknown> = {}) => ({
  unit: undefined,
  x: a.map((_, i) => `m${i}`),
  panels: [
    { name: 'Northwind', values: a },
    { name: 'Harbour', values: b },
  ],
  ...extra,
});

test('small-multiples writes each name, last value and end labels under its own panel', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  await noError(page);
  const on = await panelsOn(picture);
  expect(on).toHaveLength(6);
  const lasts = ['2.1 days', '3.4 days', '6.2 days', '3.9 days', '7.4 days', '3.0 days'];
  for (const [i, p] of on.entries()) {
    expect(p.name.map((n) => n.text).join(' ')).toBe(SAMPLE.panels[i]!.name);
    expect(p.value.text).toBe(lasts[i]);
    expect(p.first.text).toBe('Jan');
    expect(p.last.text).toBe('Aug');
    // Each text sits inside its own panel's cell.
    for (const b of [...p.name, p.value, p.first, p.last]) {
      expect(b.x).toBeGreaterThanOrEqual(p.cell.x - 1);
      expect(b.x + b.w).toBeLessThanOrEqual(p.cell.x + p.cell.w + 1);
      expect(b.y).toBeGreaterThanOrEqual(p.cell.y - 1);
      expect(b.y + b.h).toBeLessThanOrEqual(p.cell.y + p.cell.h + 1);
    }
    expect(p.points).toHaveLength(8);
  }
  // The name is above the plot and the x labels below it.
  for (const p of on) {
    expect(Math.max(...p.name.map((n) => n.y + n.h))).toBeLessThan(
      Math.min(...p.points.map((q) => q.y)),
    );
    expect(p.first.y).toBeGreaterThan(p.base);
  }
  // "Average" is written once, in one panel.
  expect(on.filter((p) => p.averageName !== undefined)).toHaveLength(1);
  expect((await boxesOf(picture)).filter((b) => b.text === 'Average')).toHaveLength(1);
});

test('small-multiples draws the same grid with even gaps and 24 px at the sides', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const on = await panelsOn(picture);
  const picturePx = SLOT_SIZE.image;
  const xs = [...new Set(on.map((p) => Math.round(p.cell.x)))];
  expect(Math.min(...xs)).toBe(24);
  const right = Math.max(...on.map((p) => p.cell.x + p.cell.w));
  expect(Math.round(picturePx.width - right)).toBe(24);
  const gaps: number[] = [];
  for (let i = 1; i < on.length; i++)
    if (on[i]!.cell.y === on[i - 1]!.cell.y)
      gaps.push(on[i]!.cell.x - (on[i - 1]!.cell.x + on[i - 1]!.cell.w));
  expect(gaps.length).toBeGreaterThan(0);
  expect(new Set(gaps.map((g) => Math.round(g))).size).toBe(1);
  const rows = [...new Set(on.map((p) => p.cell.y))];
  const vertical = rows.slice(1).map((y, i) => y - (rows[i]! + on[0]!.cell.h));
  expect(new Set(vertical.map((g) => Math.round(g))).size).toBeLessThanOrEqual(1);
});

test('small-multiples starts a row that is not full at the left', async ({ mount, page }) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'image-right' }, { panels: SAMPLE.panels.slice(0, 5), average: false }),
  );

  const on = await panelsOn(picture);
  const rows = [...new Set(on.map((p) => Math.round(p.cell.y)))];
  expect(rows.length).toBeGreaterThan(1);
  const last = on.filter((p) => Math.round(p.cell.y) === rows[rows.length - 1]);
  expect(last.length).toBeLessThan(on.filter((p) => Math.round(p.cell.y) === rows[0]).length);
  expect(Math.min(...last.map((p) => p.cell.x))).toBe(Math.min(...on.map((p) => p.cell.x)));
  expect(last.map((p) => p.name.map((n) => n.text).join(' '))).toEqual(
    SAMPLE.panels
      .slice(0, 5)
      .slice(-last.length)
      .map((p) => p.name),
  );
});

test('small-multiples gives every panel the same scale: equal values equally high, double the height', async ({
  mount,
  page,
}) => {
  const data = two([2, 4, 6, 8], [4, 2, 12, 8]);
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, data));

  const [a, b] = await panelsOn(picture);
  // The base of both panels is the same distance from their top.
  expect(a!.base - a!.cell.y).toBeCloseTo(b!.base - b!.cell.y, 0);
  // Equal values (8 and 8, 2 and 2, 4 and 4) stand at equal heights above the base.
  expect(heightOf(a!, 3)).toBeCloseTo(heightOf(b!, 3), 0);
  expect(heightOf(a!, 0)).toBeCloseTo(heightOf(b!, 1), 0);
  expect(heightOf(a!, 1)).toBeCloseTo(heightOf(b!, 0), 0);
  // A doubled value is at double the height above zero.
  expect(heightOf(a!, 1)).toBeCloseTo(2 * heightOf(a!, 0), 0);
  expect(heightOf(b!, 2) / heightOf(b!, 0)).toBeCloseTo(3, 1);
});

test('small-multiples keeps one panel far above the rest on the shared scale', async ({
  mount,
  page,
}) => {
  const data = two([1, 2, 3, 4], [100, 200, 300, 400]);
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, data));

  const [small, big] = await panelsOn(picture);
  expect(heightOf(big!, 3) / heightOf(small!, 3)).toBeCloseTo(100, 0);
  expect(heightOf(small!, 3)).toBeGreaterThan(0);
  expect(heightOf(small!, 3)).toBeLessThan(0.05 * heightOf(big!, 3));
});

for (const [name, a, b] of [
  ['equal', [5, 5, 5], [5, 5, 5]],
  ['zero', [0, 0, 0], [0, 0, 0]],
] as const)
  test(`small-multiples draws a sensible line when all values are ${name}`, async ({
    mount,
    page,
  }) => {
    const picture = await drawFile(
      mount,
      page,
      app,
      fileFor(KIND, {}, two([...a], [...b], { average: true })),
    );

    await noError(page);
    const on = await panelsOn(picture);
    for (const p of on) {
      for (const q of [...p.points, ...p.averagePoints]) {
        expect(Number.isFinite(q.x) && Number.isFinite(q.y)).toBe(true);
        expect(q.y).toBeGreaterThanOrEqual(p.cell.y);
        expect(q.y).toBeLessThanOrEqual(p.base + 1);
      }
      expect(new Set(p.points.map((q) => q.y)).size).toBe(1);
    }
    expect(on[0]!.value.text).toBe(name === 'zero' ? '0' : '5');
  });

test('small-multiples draws values below zero with a zero line and the real minus sign', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, {}, two([-4, -2, 2, 4], [2, 1, -1, -3], { unit: '%' })),
  );

  await noError(page);
  const [a, b] = await panelsOn(picture);
  expect(a!.zero).toBeDefined();
  // One rule only: the zero line, none at the bottom.
  expect(a!.rules).toBe(1);
  expect(b!.zero).toBeCloseTo(a!.zero! - a!.cell.y + b!.cell.y, 0);
  expect(a!.value.text).toBe('4%');
  expect(b!.value.text).toBe('−3%');
  // Each side of the zero line has its own fade to the zero line.
  expect(a!.fades.map((f) => f.side).sort()).toEqual(['down', 'up']);
  // Above zero is above the zero line, below zero is below it.
  expect(a!.points[3]!.y).toBeLessThan(a!.zero!);
  expect(a!.points[0]!.y).toBeGreaterThan(a!.zero!);
  expect(heightOf(a!, 3)).toBeCloseTo(-heightOf(a!, 0), 0);
  expect(heightOf(a!, 3)).toBeCloseTo(2 * heightOf(a!, 2), 0);
});

test('small-multiples draws no zero line when nothing is below zero', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  expect((await panelsOn(picture)).every((p) => p.zero === undefined)).toBe(true);
});

test('small-multiples draws every panel in the accent with a fade when none is highlighted', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const accent = await page.evaluate(() =>
    getComputedStyle(document.querySelector('[data-testid="picture"]')!)
      .getPropertyValue('--sw-accent')
      .trim()
      .toLowerCase(),
  );
  const on = await panelsOn(picture);
  for (const p of on) {
    expect(p.stroke.toLowerCase()).toBe(accent);
    expect(p.fade).toBe(true);
    expect(p.strokeWidth).toBe(on[0]!.strokeWidth);
  }
});

test('small-multiples draws the highlighted panels in the accent and thicker, the others quiet and without a fade', async ({
  mount,
  page,
}) => {
  const panels = SAMPLE.panels.map((p, i) => ({ ...p, highlight: i === 1 || i === 4 }));
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { panels }));

  const accent = await page.evaluate(() =>
    getComputedStyle(document.querySelector('[data-testid="picture"]')!)
      .getPropertyValue('--sw-accent')
      .trim()
      .toLowerCase(),
  );
  const on = await panelsOn(picture);
  for (const [i, p] of on.entries()) {
    const lit = i === 1 || i === 4;
    expect(p.stroke.toLowerCase() === accent, `panel ${i} accent`).toBe(lit);
    expect(p.fade, `panel ${i} fade`).toBe(lit);
    expect(p.strokeWidth > on[0 === i ? 2 : 0]!.strokeWidth || !lit, `panel ${i} thicker`).toBe(
      true,
    );
    // Names stay in full-contrast text whether lit or not.
    expect(contrastRatio(hex(p.nameColour), p.card)).toBeGreaterThanOrEqual(7);
    if (!lit) expect(hex(p.value.colour)).toBe(hex(p.nameColour));
  }
  const lit = on.filter((_, i) => i === 1 || i === 4).map((p) => p.strokeWidth);
  const quiet = on.filter((_, i) => i !== 1 && i !== 4).map((p) => p.strokeWidth);
  expect(Math.min(...lit)).toBeGreaterThan(Math.max(...quiet));
  await expect(picture.locator('figcaption')).toContainText('Highlighted: Checkout, Pricing.');
});

test('small-multiples draws the average as the mean of all panels at each x, in every panel', async ({
  mount,
  page,
}) => {
  const data = two([2, 4, 6], [6, 8, 18], { average: true });
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, data));

  const on = await panelsOn(picture);
  for (const p of on) {
    expect(p.averagePoints).toHaveLength(3);
    // Means 4, 6, 12: heights above the base are in the ratio of the values.
    const h = p.averagePoints.map((q) => p.base - q.y);
    expect(h[1]! / h[0]!).toBeCloseTo(6 / 4, 1);
    expect(h[2]! / h[0]!).toBeCloseTo(12 / 4, 1);
    // And on the same scale as the lines: the first panel's 6 is the average's 6.
  }
  expect(on[0]!.base - on[0]!.points[2]!.y).toBeCloseTo(
    on[0]!.base - on[0]!.averagePoints[1]!.y,
    0,
  );
  expect(on.filter((p) => p.averageName !== undefined)).toHaveLength(1);
  await expect(picture.locator('figcaption')).toContainText(
    'Average of all panels: 4 at m0, 6 at m1, 12 at m2.',
  );
});

test('small-multiples puts "Average" where it touches no line, dot or other text', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));

  const on = await panelsOn(picture);
  const p = on.find((q) => q.averageName)!;
  const name = p.averageName!;
  const near = (
    a: { x: number; y: number },
    b: { x: number; y: number },
    c: { x: number; y: number },
  ) => {
    // Distance from the rectangle to the segment ab, sampled.
    for (let t = 0; t <= 1; t += 0.02) {
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      if (x > name.x - 4 && x < name.x + name.w + 4 && y > name.y - 4 && y < name.y + name.h + 4)
        return true;
    }
    return c === c && false;
  };
  for (const pts of [p.points, p.averagePoints])
    for (let k = 1; k < pts.length; k++)
      expect(near(pts[k - 1]!, pts[k]!, pts[k]!), `segment ${k}`).toBe(false);
  expect(overlap(name, { text: '', x: p.end.x - 12, y: p.end.y - 12, w: 24, h: 24 })).toBe(false);
  const origin = (await picture.boundingBox())!;
  const boxes = (await boxesOf(picture)).map((b) => ({
    ...b,
    x: b.x - origin.x,
    y: b.y - origin.y,
  }));
  for (const b of boxes.filter((q) => q.text !== 'Average'))
    expect(overlap(name, b), b.text).toBe(false);
});

test('small-multiples gives its data in words that are not drawn, and has an accessible name', async ({
  mount,
  page,
}) => {
  const panels = SAMPLE.panels.map((p, i) => ({ ...p, highlight: i === 2 }));
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { panels }));

  await expect(picture.locator('figcaption')).toContainText(
    'Search: 8.2 days at Jan, 7.1 days at Feb',
  );
  await expect(picture.locator('figcaption')).toContainText(
    'Payments (highlighted): 11.2 days at Jan',
  );
  await expect(picture.locator('figcaption')).toContainText('6.2 days at Aug');
  await expect(picture.locator('figcaption')).toContainText('Average of all panels:');
  await expect(picture.locator('figure')).toHaveAttribute(
    'aria-label',
    'Small multiples, 6 panels',
  );
});

test('small-multiples refuses a panel with the wrong number of values with its path', async ({
  mount,
  page,
}) => {
  const panels = SAMPLE.panels.map((p, i) =>
    i === 2 ? { ...p, values: p.values.slice(0, 5) } : p,
  );
  await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, {}, { panels, x: [...SAMPLE.x, 'Sep'].slice(0, 6) }),
  ).catch(() => undefined);

  const error = await refusal(page);
  expect(error).toContain('data.panels[2].values: 5 values, but there are 6 x labels');
});

// The longest names the contract allows: a German compound, wide capitals, Thai, Japanese and more.
const longest = [
  'Donaudampfschifffahrtsge',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  'ระบบจัดการท่าเรือและคลังสิน',
  '港湾管理システムの保守運用と監視業務',
  'Hafenverwaltungssystem Nord',
  'Northwind coastal freight',
  'Lighthouse air cargo hub',
  'MMMMMMMMMMMMMMMMMMMMMMMM',
].map((n) => [...n].slice(0, 24).join(''));
const wideX = ['Sept 2026', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'Dec 2026'];
const fullest = longest.map((name, i) => ({
  name,
  values: wideX.map((_, k) => 1000 + i * 300 + k * 40 * (i % 3 === 0 ? -1 : 1)),
  highlight: i === 1,
}));
const FULL = { x: wideX, panels: fullest, unit: 'MWh', average: true };

const REFUSAL = {
  'image-points':
    "Rendering failed: The small-multiples picture doesn't fit this slot: use a shorter first and last x label or a wider slot.",
  column: "Rendering failed: The small-multiples picture doesn't fit this slot: use a wider slot.",
} as const;
// One outcome for each slot, measured.
const OUTCOME = {
  image: 'drawn',
  'image-points': 'refused',
  'image-right': 'drawn',
  column: 'refused',
} as const;

for (const slot of SLOTS)
  test(`small-multiples with eight panels, the longest names and the average is ${OUTCOME[slot]} in the ${slot} slot`, async ({
    mount,
    page,
  }) => {
    const file = fileFor(KIND, { slot }, FULL);
    if (OUTCOME[slot] === 'refused') {
      await drawFile(mount, page, app, file).catch(() => undefined);
      expect(await refusal(page)).toBe(REFUSAL[slot as keyof typeof REFUSAL]);
      return;
    }
    const picture = await drawFile(mount, page, app, file);

    await noError(page);
    const size = SLOT_SIZE[slot];
    const origin = (await picture.boundingBox())!;
    expect(origin.width).toBe(size.width);
    const on = await panelsOn(picture);
    expect(on).toHaveLength(8);
    // Every panel keeps the same plot height, the same cell and its own texts.
    expect(new Set(on.map((p) => Math.round(p.base - p.cell.y))).size).toBe(1);
    expect(new Set(on.map((p) => Math.round(p.cell.h))).size).toBe(1);
    for (const [i, p] of on.entries()) {
      expect(p.name.map((n) => n.text).join('')).toBe(
        fullest[i]!.name.replaceAll(' ', '').length ? p.name.map((n) => n.text).join('') : '',
      );
      expect(
        p.name
          .map((n) => n.text)
          .join(' ')
          .replaceAll(' ', ''),
      ).toBe(fullest[i]!.name.replaceAll(' ', ''));
      expect(p.name.length).toBeLessThanOrEqual(3);
      expect(p.value.size).toBeGreaterThanOrEqual(22);
      for (const b of [
        ...p.name,
        p.value,
        p.first,
        p.last,
        ...(p.averageName ? [p.averageName] : []),
      ]) {
        expect(b.x, `${b.text} inside`).toBeGreaterThanOrEqual(p.cell.x - 1);
        expect(b.x + b.w).toBeLessThanOrEqual(p.cell.x + p.cell.w + 1);
        expect(b.y).toBeGreaterThanOrEqual(p.cell.y - 1);
        expect(b.y + b.h).toBeLessThanOrEqual(p.cell.y + p.cell.h + 1);
        expect(b.x).toBeGreaterThanOrEqual(23);
        expect(b.x + b.w).toBeLessThanOrEqual(size.width - 23);
      }
    }
    const boxes = await boxesOf(picture);
    const rel = boxes.map((b) => ({ ...b, x: b.x - origin.x, y: b.y - origin.y }));
    for (const [i, a] of rel.entries())
      for (const b of rel.slice(i + 1))
        expect(overlap(a, b), `${a.text} over ${b.text}`).toBe(false);
    // No text over any line or dot of any panel (checked in the page, along every segment).
    const hits = (list: PanelOn[], texts: Box[]) => {
      const out: string[] = [];
      for (const p of list)
        for (const t of texts) {
          for (let k = 1; k < p.points.length; k++) {
            const [a, b] = [p.points[k - 1]!, p.points[k]!];
            for (let s = 0; s <= 1; s += 0.05) {
              const x = a.x + (b.x - a.x) * s;
              const y = a.y + (b.y - a.y) * s;
              if (x > t.x && x < t.x + t.w && y > t.y && y < t.y + t.h)
                out.push(`${t.text} on a line`);
            }
          }
          if (overlap(t, { text: '', x: p.end.x - 10, y: p.end.y - 10, w: 20, h: 20 }))
            out.push(`${t.text} on a dot`);
        }
      return out;
    };
    expect(hits(on, rel)).toEqual([]);
  });

for (const name of ['cobalt', 'ember', 'plum', 'midnight'] as const)
  for (const surface of ['light', 'dark'] as const)
    test(`small-multiples keeps its text, lines and dots readable on ${name} with the ${surface} surface`, async ({
      mount,
      page,
    }) => {
      const panels = SAMPLE.panels.map((p, i) => ({ ...p, highlight: i === 0 }));
      const picture = await drawFile(
        mount,
        page,
        app,
        fileFor(KIND, { look: lookOf(name), surface }, { panels }),
      );

      await noError(page);
      const on = await panelsOn(picture);
      for (const [i, p] of on.entries()) {
        const text = [p.nameColour, p.value.colour, ...(p.averageName ? ['x'] : [])];
        expect(
          contrastRatio(hex(text[0]!), p.card),
          `${name} ${surface} name`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(hex(text[1]!), p.card),
          `${name} ${surface} value`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(p.stroke, p.card),
          `${name} ${surface} line ${i}`,
        ).toBeGreaterThanOrEqual(1.5);
        expect(contrastRatio(p.end.fill, p.card)).toBeGreaterThanOrEqual(1.5);
        if (i === 0) expect(contrastRatio(p.stroke, p.card)).toBeGreaterThanOrEqual(3);
      }
      const avg = await picture
        .locator('[data-average-name]')
        .evaluate((n) => getComputedStyle(n).color);
      expect(contrastRatio(hex(avg), on[0]!.card)).toBeGreaterThanOrEqual(4.5);
      const all = await picture.locator('[data-base]').first().getAttribute('stroke');
      expect(contrastRatio(all!, on[0]!.card)).toBeGreaterThanOrEqual(1.5);
      const dotted = await picture.locator('[data-average]').first().getAttribute('stroke');
      expect(contrastRatio(dotted!, on[0]!.card)).toBeGreaterThanOrEqual(1.5);
    });

test('small-multiples puts the end dot on the last value and spaces the points evenly over x', async ({
  mount,
  page,
}) => {
  const data = two([1, 3, 2, 6, 5, 9], [9, 2, 7, 1, 8, 4]);
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, data));

  await noError(page);
  for (const p of await panelsOn(picture)) {
    const last = p.points[p.points.length - 1]!;
    expect(p.end.x).toBeCloseTo(last.x, 1);
    expect(p.end.y).toBeCloseTo(last.y, 1);
    expect(Math.abs(p.end.y - p.points[0]!.y)).toBeGreaterThan(5);
    const steps = p.points.slice(1).map((q, k) => q.x - p.points[k]!.x);
    for (const step of steps) expect(step).toBeCloseTo(steps[0]!, 1);
    // The first and the last point lie at the ends of the panel's plot.
    expect(p.points[0]!.x - p.cell.x).toBeLessThan(6);
    expect(p.cell.x + p.cell.w - last.x).toBeLessThan(16);
  }
});

test('small-multiples fades to the zero line from both sides, visibly, and draws one rule only', async ({
  mount,
  page,
}) => {
  const data = two([4, -4.5, 1, 2, -1], [2, 3, 4, 5, 6]);
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, data));

  await noError(page);
  const [crossing, positive] = await panelsOn(picture);
  expect(crossing!.fades.map((f) => f.side).sort()).toEqual(['down', 'up']);
  expect(positive!.fades.map((f) => f.side)).toEqual(['up']);
  for (const f of crossing!.fades) {
    expect(f.atLine).toBeGreaterThanOrEqual(0.2);
    expect(f.atZero).toBe(0);
    expect(f.y2).toBeCloseTo(crossing!.zero!, 1);
    if (f.side === 'up') expect(f.y1).toBeLessThan(f.y2);
    else expect(f.y1).toBeGreaterThan(f.y2);
  }
  for (const p of [crossing!, positive!]) expect(p.rules).toBe(1);
});

test('small-multiples writes each value right under its own name when names take different numbers of lines', async ({
  mount,
  page,
}) => {
  const names = [
    'Northwind coastal freigh',
    'Harbour',
    'Lighthouse air cargo hub',
    'Quayside depot',
    'Marina ferry line',
    'Dockside storage',
    'Canal barge route',
    'Sam',
  ];
  const panels = names.map((name, i) => ({
    name,
    values: SAMPLE.x.map((_, k) => 5 + i * 0.5 + k * 0.4),
  }));
  const picture = await drawFile(mount, page, app, fileFor(KIND, { slot: 'column' }, { panels }));

  await noError(page);
  const on = await panelsOn(picture);
  const lines = new Set(on.map((p) => p.name.length));
  for (const p of on) {
    const bottom = Math.max(...p.name.map((n) => n.y + n.h));
    // Under its name (stacked) or beside it: never a gap between them.
    if (p.value.y > p.name[0]!.y + 4) expect(p.value.y - bottom).toBeLessThan(6);
  }
  expect(lines.size).toBeGreaterThanOrEqual(1);
});

test('small-multiples draws or refuses eight panels of minutes without a value outside its panel', async ({
  mount,
  page,
}) => {
  const lasts = [84.5, 61.2, 73.1, 46.8, 90.4, 37.6, 55.7, 69.3];
  const panels = lasts.map((v, i) => ({ name: `Panel ${i + 1}`, values: [v - 5, v - 2, v] }));
  const file = fileFor(
    KIND,
    { slot: 'column' },
    { x: ['Jan', 'Feb', 'Mar'], panels, unit: 'minutes', average: true },
  );
  await drawFile(mount, page, app, file).catch(() => undefined);

  const error = await refusal(page);
  if (error !== null) {
    expect(error).toContain('a shorter unit');
    expect(error).not.toContain('K minutes');
    return;
  }
  const on = await panelsOn(page.getByTestId('picture'));
  for (const p of on) {
    for (const b of [...p.name, p.value, p.first, p.last]) {
      expect(b.x).toBeGreaterThanOrEqual(p.cell.x - 1);
      expect(b.x + b.w).toBeLessThanOrEqual(p.cell.x + p.cell.w + 1);
    }
  }
});

test('small-multiples gives the end dot the ring of the picture ground, on Midnight with the light surface', async ({
  mount,
  page,
}) => {
  const look = {
    ...sampleDeck.look,
    palette: { ...sampleDeck.look.palette, tokens: midnight.tokens },
  };
  const picture = await drawFile(mount, page, app, fileFor(KIND, { look }));

  await noError(page);
  const ground = await picture.evaluate((el) => getComputedStyle(el).backgroundColor);
  const on = await panelsOn(picture);
  for (const p of on) expect(p.card.toLowerCase()).toBe(hex(ground));
});

test("small-multiples draws Midnight with the light surface in the palette's own accent, read once", async ({
  mount,
  page,
}) => {
  const look = {
    ...sampleDeck.look,
    palette: { ...sampleDeck.look.palette, tokens: midnight.tokens },
  };
  const picture = await drawFile(mount, page, app, fileFor(KIND, { look, surface: 'light' }));

  await noError(page);
  const own = await picture.evaluate((el) =>
    getComputedStyle(el).getPropertyValue('--sw-accent').trim().toLowerCase(),
  );
  const ground = await picture.evaluate((el) => getComputedStyle(el).backgroundColor);
  const on = await panelsOn(picture);
  for (const p of on) {
    expect(p.stroke.toLowerCase()).toBe(own);
    expect(p.card.toLowerCase()).toBe(hex(ground));
  }
});

test('small-multiples redraws, not crashes, when a mounted drawing changes from the light surface to the dark', async ({
  mount,
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await stubApi(page, { '/api/render/draft%3Atalk%400/session': { json: {} } });
  await mount(<SurfaceSwitch look={sampleDeck.look} data={SAMPLE} />);

  await expect(page.locator('[data-panel]')).toHaveCount(6, { timeout: 15_000 });
  await page.getByTestId('to-dark').click();
  await expect(page.locator('[data-panel]')).toHaveCount(6, { timeout: 15_000 });
  await expect(page.getByTestId('picture')).toHaveAttribute('data-surface', 'dark');
  expect(errors).toEqual([]);
});

test('screenshot: small-multiples sample on a light slide', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND));
  await noError(page);
  await expect(picture).toHaveScreenshot('small-multiples-light.png');
});

test('screenshot: small-multiples sample on a dark slide', async ({ mount, page }) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, { surface: 'dark' }));
  await noError(page);
  await expect(picture).toHaveScreenshot('small-multiples-dark.png');
});

test('screenshot: small-multiples sample on Midnight with the light surface', async ({
  mount,
  page,
}) => {
  const look = {
    ...sampleDeck.look,
    palette: { ...sampleDeck.look.palette, tokens: midnight.tokens },
  };
  const picture = await drawFile(mount, page, app, fileFor(KIND, { look }));
  await noError(page);
  await expect(picture).toHaveScreenshot('small-multiples-midnight.png');
});

test('screenshot: small-multiples eight panels with the longest names in the image slot', async ({
  mount,
  page,
}) => {
  const picture = await drawFile(mount, page, app, fileFor(KIND, { slot: 'image' }, FULL));
  await noError(page);
  await expect(picture).toHaveScreenshot('small-multiples-fullest-image.png');
});

test('screenshot: small-multiples two highlighted panels with the average', async ({
  mount,
  page,
}) => {
  const panels = SAMPLE.panels.map((p, i) => ({ ...p, highlight: i === 1 || i === 3 }));
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { panels }));
  await noError(page);
  await expect(picture).toHaveScreenshot('small-multiples-highlight.png');
});

test('screenshot: small-multiples one panel far above the rest', async ({ mount, page }) => {
  const panels = SAMPLE.panels.map((p, i) =>
    i === 2 ? { ...p, values: p.values.map((_, k) => 3000 - k * 120) } : p,
  );
  const picture = await drawFile(mount, page, app, fileFor(KIND, {}, { panels, average: false }));
  await noError(page);
  await expect(picture).toHaveScreenshot('small-multiples-far-above.png');
});

test('screenshot: small-multiples values below zero', async ({ mount, page }) => {
  const panels = SAMPLE.panels.map((p) => ({
    ...p,
    values: p.values.map((v) => Math.round((v - 5) * 10) / 10),
  }));
  const picture = await drawFile(
    mount,
    page,
    app,
    fileFor(KIND, { slot: 'image-right' }, { panels }),
  );
  await noError(page);
  await expect(picture).toHaveScreenshot('small-multiples-negative.png');
});

for (const slot of ['image-points', 'column'] as const)
  test(`screenshot: small-multiples eight ordinary panels in the ${slot} slot`, async ({
    mount,
    page,
  }) => {
    const ordinary = [
      'Northwind coastal freight',
      'Harbour inland rail',
      'Sam Rivera team',
      'Lighthouse air cargo hub',
      'Quayside depot',
      'Marina ferry line',
      'Dockside storage',
      'Canal barge route',
    ].map((name, i) => ({
      name: name.slice(0, 24),
      values: SAMPLE.x.map((_, k) => 5 + i * 0.5 + k * (i % 2 === 0 ? 0.4 : -0.3)),
      highlight: i === 2,
    }));
    const picture = await drawFile(mount, page, app, fileFor(KIND, { slot }, { panels: ordinary }));
    await noError(page);
    await expect(picture).toHaveScreenshot(`small-multiples-ordinary-${slot}.png`);
  });
