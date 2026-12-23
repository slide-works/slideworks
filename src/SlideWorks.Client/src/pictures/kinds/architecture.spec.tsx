import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { sampleDeck } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { contrastRatio } from '../../templates/editor/contrast';
import type { ArchitectureData } from './architecture/types';

const ROUTE = '/render/picture#token=api-token&template=talk&version=0';
const SESSION = '/api/render/draft%3Atalk%400/session';

// The guide's own sample, so the guide cannot drift from what is drawn.
interface Fs {
  readFileSync(path: string, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');
const guide = fs.readFileSync('../contracts/pictures/architecture.md', 'utf8');
const sample = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]) as {
  slot: string;
  data: ArchitectureData;
};

const fileOf = (overrides: Record<string, unknown> = {}, data: Partial<ArchitectureData> = {}) => ({
  name: 'picture.json',
  mimeType: 'application/json',
  buffer: Buffer.from(
    JSON.stringify({
      ...sample,
      look: sampleDeck.look,
      ...overrides,
      data: { ...sample.data, ...data },
    }),
  ),
});

async function draw(
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  page: Page,
  file: ReturnType<typeof fileOf>,
) {
  await stubApi(page, { [SESSION]: { json: {} } });
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await page.getByTestId('picture-file').setInputFiles(file);
  await expect(page.getByTestId('picture-page')).toHaveAttribute('data-settled', 'true');
  return page.getByTestId('picture');
}
const noError = (page: Page) =>
  expect(page.getByTestId('picture-page')).not.toHaveAttribute('data-error', /.*/);

type Box = { x: number; y: number; width: number; height: number };
type Geometry = {
  cards: Box[];
  groups: Box[];
  labels: Box[];
  heads: Box[];
  lines: { start: { x: number; y: number }; end: { x: number; y: number } }[];
  picture: Box;
};

// Everything the checks need, in screen pixels, read from the drawing as it is.
const geometryOf = (picture: Locator) =>
  picture.evaluate((root): Geometry => {
    const box = (el: Element): Box => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    const byIndex = (selector: string, attribute: string) =>
      [...root.querySelectorAll(selector)]
        .sort((a, b) => Number(a.getAttribute(attribute)) - Number(b.getAttribute(attribute)))
        .map(box);
    const ends = [...root.querySelectorAll('[data-edge]')]
      .sort((a, b) => Number(a.getAttribute('data-edge')) - Number(b.getAttribute('data-edge')))
      .map((g) => {
        const path = g.querySelector<SVGPathElement>('[data-line]')!;
        const at = (length: number) => {
          const p = path.getPointAtLength(length).matrixTransform(path.getScreenCTM()!);
          return { x: p.x, y: p.y };
        };
        return { start: at(0), end: at(path.getTotalLength()) };
      });
    const heads = [...root.querySelectorAll('[data-edge]')]
      .sort((a, b) => Number(a.getAttribute('data-edge')) - Number(b.getAttribute('data-edge')))
      .map((g) => box(g.querySelector('[data-head]')!));
    return {
      cards: byIndex('[data-node]', 'data-node'),
      groups: byIndex('[data-group]', 'data-group'),
      labels: byIndex('[data-edge-label]', 'data-edge-label'),
      heads,
      lines: ends,
      picture: box(root),
    };
  });

// The drawn diagram, not the words kept for screen readers.
const drawn = (picture: Locator) => picture.locator('[aria-hidden="true"]');

// The scale the diagram is drawn at: read from the stage's own transform.
const scaleOf = (picture: Locator) =>
  drawn(picture)
    .first()
    .evaluate((stage) => new DOMMatrix(getComputedStyle(stage).transform).a);

const SLACK = 2;
const gapBetween = (a: Box, b: Box) =>
  Math.hypot(
    Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width)),
    Math.max(0, a.y - (b.y + b.height), b.y - (a.y + a.height)),
  );
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width - 0.5 &&
  b.x < a.x + a.width - 0.5 &&
  a.y < b.y + b.height - 0.5 &&
  b.y < a.y + a.height - 0.5;
// How far a point is from the outline of a box: 0 when it lies on the edge, never inside or short of it.
function offEdge(p: { x: number; y: number }, b: Box) {
  const dx = Math.max(b.x - p.x, 0, p.x - (b.x + b.width));
  const dy = Math.max(b.y - p.y, 0, p.y - (b.y + b.height));
  if (dx > 0 || dy > 0) return Math.hypot(dx, dy);
  return Math.min(p.x - b.x, b.x + b.width - p.x, p.y - b.y, b.y + b.height - p.y);
}
const nodeIndex = (data: ArchitectureData, id: string) => data.nodes.findIndex((n) => n.id === id);

// Arrows end on the edge of the right cards: each starts on its own `from` card and ends on its `to` card.
function expectArrowsJoin(geometry: Geometry, data: ArchitectureData) {
  data.edges.forEach((edge, i) => {
    const from = geometry.cards[nodeIndex(data, edge.from)]!;
    const to = geometry.cards[nodeIndex(data, edge.to)]!;
    expect(
      offEdge(geometry.lines[i]!.start, from),
      `edge ${i} starts on ${edge.from}`,
    ).toBeLessThan(SLACK);
    expect(offEdge(geometry.lines[i]!.end, to), `edge ${i} ends on ${edge.to}`).toBeLessThan(SLACK);
    // The head is at the arrow's own target, outside it and pointing in: its box touches the target card and not the
    // source card, and sits before the card's edge, not over it.
    const head = geometry.heads[i]!;
    expect(gapBetween(head, to), `head ${i} touches ${edge.to}`).toBeLessThan(SLACK);
    expect(overlaps(head, to), `head ${i} is outside ${edge.to}`).toBe(false);
    expect(gapBetween(head, from), `head ${i} is away from ${edge.from}`).toBeGreaterThan(SLACK);
  });
}

// No label sits on a card, another label or any arrow head.
function expectLabelsClear(geometry: Geometry) {
  geometry.labels.forEach((label, i) => {
    geometry.cards.forEach((card, c) =>
      expect(overlaps(label, card), `label ${i} on card ${c}`).toBe(false),
    );
    geometry.labels.forEach((other, o) => {
      if (o > i) expect(overlaps(label, other), `label ${i} on label ${o}`).toBe(false);
    });
    geometry.heads.forEach((head, h) =>
      expect(overlaps(label, head), `label ${i} on the head of edge ${h}`).toBe(false),
    );
  });
}

// The fullest graph the data allows: 12 boxes in 3 groups and 1 outside, and 16 labelled arrows, one dotted. Five layers
// deep, so it is as full as the image slot can hold at full size.
const full = (): ArchitectureData => ({
  direction: 'right',
  groups: [
    { id: 'clients', label: 'Clients' },
    { id: 'services', label: 'Services' },
    { id: 'data', label: 'Data' },
  ],
  nodes: [
    { id: 'web', label: 'Web', group: 'clients', icon: 'terminal' },
    { id: 'mobile', label: 'Mobile', group: 'clients', icon: 'phone' },
    { id: 'gw', label: 'Gateway', icon: 'shield' },
    { id: 'search', label: 'Search', group: 'services', icon: 'search' },
    { id: 'booking', label: 'Booking', group: 'services', icon: 'calendar' },
    { id: 'rates', label: 'Rates', group: 'services', icon: 'ticket', tone: 'accent' },
    { id: 'redis', label: 'Redis', group: 'data', icon: 'bolt' },
    { id: 'pg', label: 'Postgres', group: 'data', icon: 'database' },
    { id: 'bus', label: 'Bus', group: 'data', icon: 'cycle' },
    { id: 'pay', label: 'Payments', icon: 'coins', tone: 'quiet' },
    { id: 'sup', label: 'Supplier', icon: 'globe' },
    { id: 'lone', label: 'Audit log', icon: 'document', tone: 'quiet' },
  ],
  edges: [
    { from: 'web', to: 'gw', label: 'HTTPS' },
    { from: 'mobile', to: 'gw', label: 'HTTPS' },
    { from: 'gw', to: 'search', label: 'query' },
    { from: 'gw', to: 'booking', label: 'book' },
    { from: 'gw', to: 'rates', label: 'quote' },
    { from: 'search', to: 'redis', label: 'cache' },
    { from: 'rates', to: 'redis', label: 'read' },
    { from: 'rates', to: 'sup', label: 'on a miss', dashed: true },
    { from: 'booking', to: 'pg', label: 'save' },
    { from: 'booking', to: 'bus', label: 'publish' },
    { from: 'rates', to: 'bus', label: 'log' },
    { from: 'search', to: 'pg', label: 'index' },
    { from: 'bus', to: 'pay', label: 'charge' },
    { from: 'pg', to: 'pay', label: 'ledger' },
    { from: 'sup', to: 'pay', label: 'fees' },
    { from: 'redis', to: 'pay', label: 'tally' },
  ],
});

// As full as the image slot holds at full size: 9 boxes in 2 groups, 10 labelled arrows, one dotted.
const dense = (): ArchitectureData => ({
  direction: 'right',
  groups: [
    { id: 'clients', label: 'Clients' },
    { id: 'data', label: 'Data' },
  ],
  nodes: [
    { id: 'web', label: 'Web', group: 'clients', icon: 'terminal' },
    { id: 'mobile', label: 'Mobile', group: 'clients', icon: 'phone' },
    { id: 'gw', label: 'Gateway', icon: 'shield' },
    { id: 'search', label: 'Search', icon: 'search' },
    { id: 'rates', label: 'Rates', icon: 'ticket', tone: 'accent' },
    { id: 'redis', label: 'Redis', group: 'data', icon: 'bolt' },
    { id: 'pg', label: 'Postgres', group: 'data', icon: 'database' },
    { id: 'sup', label: 'Supplier', icon: 'globe' },
    { id: 'lone', label: 'Audit log', icon: 'document', tone: 'quiet' },
  ],
  edges: [
    { from: 'web', to: 'gw', label: 'HTTPS' },
    { from: 'mobile', to: 'gw', label: 'HTTPS' },
    { from: 'gw', to: 'search', label: 'query' },
    { from: 'gw', to: 'rates', label: 'quote' },
    { from: 'search', to: 'redis', label: 'cache' },
    { from: 'rates', to: 'redis', label: 'read' },
    { from: 'rates', to: 'sup', label: 'on a miss', dashed: true },
    { from: 'search', to: 'pg', label: 'index' },
    { from: 'rates', to: 'pg', label: 'save' },
    { from: 'gw', to: 'sup', label: 'proxy' },
  ],
});

test('architecture picture draws the guide sample, left to right, with every label on screen', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf());

  await noError(page);
  await expect(picture.getByRole('figure')).toHaveAttribute('data-drawing', 'done');
  for (const text of [
    'Web app',
    'Next.js',
    'BFF',
    'One per product',
    'Rates',
    'The new service',
    'Redis',
    'Supplier API',
    'GraphQL',
    'gRPC',
    'read first',
    'on a miss',
  ])
    await expect(drawn(picture).getByText(text, { exact: true })).toBeVisible();
  const g = await geometryOf(picture);
  expect(g.cards).toHaveLength(5);
  expect(g.cards[0]!.x).toBeLessThan(g.cards[1]!.x);
  expect(g.cards[1]!.x).toBeLessThan(g.cards[2]!.x);
  expect(g.cards[2]!.x).toBeLessThan(g.cards[3]!.x);
  expect(g.cards[2]!.x).toBeLessThan(g.cards[4]!.x);
  expect(g.cards[3]!.y).not.toBeCloseTo(g.cards[4]!.y, 0);
  // Each name and each detail is on its own card.
  const cardText = await picture
    .locator('[data-node]')
    .evaluateAll((cards) =>
      cards.map((card) =>
        [...card.querySelectorAll('span')]
          .filter((s) => s.children.length === 0)
          .map((s) => s.textContent),
      ),
    );
  expect(cardText).toEqual([
    ['Web app', 'Next.js'],
    ['BFF', 'One per product'],
    ['Rates', 'The new service'],
    ['Redis', '5 minute TTL'],
    ['Supplier API', 'About 900 ms'],
  ]);
  // Each arrow label is beside its own arrow: the label of the first arrow is between the first two cards.
  const labelText = await picture.locator('[data-edge-label]').allTextContents();
  expect(labelText).toEqual(['GraphQL', 'gRPC', 'read first', 'on a miss']);
  expect(g.labels[0]!.x).toBeGreaterThan(g.cards[0]!.x + g.cards[0]!.width - 1);
  expect(g.labels[0]!.x + g.labels[0]!.width).toBeLessThan(g.cards[1]!.x + 1);
  expect(g.labels[3]!.x).toBeGreaterThan(g.cards[2]!.x + g.cards[2]!.width - 1);
  await expect(picture.getByRole('figure')).toHaveAccessibleName('Diagram of 5 boxes and 4 arrows');
});

test('architecture picture draws top to bottom when the direction is down', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({ slot: 'image-right' }, { direction: 'down' }));

  await noError(page);
  const g = await geometryOf(picture);
  expect(g.cards[0]!.y).toBeLessThan(g.cards[1]!.y);
  expect(g.cards[1]!.y).toBeLessThan(g.cards[2]!.y);
  expect(g.cards[2]!.y).toBeLessThan(g.cards[3]!.y);
  expectArrowsJoin(g, { ...sample.data, direction: 'down' });
});

for (const direction of ['down', 'right'] as const) {
  test(`architecture picture puts every head at its own target, going ${direction}, with a back arrow`, async ({
    mount,
    page,
  }) => {
    const data: ArchitectureData = {
      direction,
      nodes: [
        { id: 'a', label: 'Alpha' },
        { id: 'b', label: 'Bravo' },
        { id: 'c', label: 'Charlie' },
      ],
      edges: [
        { from: 'a', to: 'b', label: 'one' },
        { from: 'b', to: 'c', label: 'two' },
        { from: 'c', to: 'a', label: 'back' },
      ],
    };
    const picture = await draw(mount, page, fileOf({ slot: 'image-right' }, data));

    await noError(page);
    expectArrowsJoin(await geometryOf(picture), data);
  });
}

test('architecture picture ends each arrow on the edge of the card it names, at its own end', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf());

  await noError(page);
  expectArrowsJoin(await geometryOf(picture), sample.data);
});

test('architecture picture draws an arrow from the node and to the node it names, whichever way it points', async ({
  mount,
  page,
}) => {
  const data: ArchitectureData = {
    nodes: [
      { id: 'a', label: 'Alpha' },
      { id: 'b', label: 'Bravo' },
      { id: 'c', label: 'Charlie' },
    ],
    edges: [
      { from: 'a', to: 'b' },
      { from: 'c', to: 'a' },
    ],
  };
  const picture = await draw(mount, page, fileOf({}, data));

  await noError(page);
  const g = await geometryOf(picture);
  expectArrowsJoin(g, data);
  // The second arrow leaves Charlie and points at Alpha: its head is at Alpha.
  expect(offEdge(g.lines[1]!.start, g.cards[2]!)).toBeLessThan(SLACK);
  expect(offEdge(g.lines[1]!.start, g.cards[0]!)).toBeGreaterThan(20);
});

// The fullest graph is too much for any slot at full size, so the page refuses it; the diagram that was laid out still
// keeps its labels off the cards, each other and the heads, and every arrow joins its own cards.
for (const [slot, direction] of [
  ['image', 'right'],
  ['image-points', 'right'],
  ['image-right', 'down'],
  ['image', 'down'],
] as const) {
  test(`architecture picture lays the fullest graph out cleanly in the ${slot} slot, ${direction}, and the page refuses it`, async ({
    mount,
    page,
  }) => {
    const data = { ...full(), direction };
    const picture = await draw(mount, page, fileOf({ slot }, data));

    await expect(page.getByTestId('picture-page')).toHaveAttribute(
      'data-error',
      /Too much for this picture/,
    );
    const g = await geometryOf(picture);
    expect(g.cards).toHaveLength(12);
    expect(g.labels).toHaveLength(16);
    expectLabelsClear(g);
    expectArrowsJoin(g, data);
  });
}

test('architecture picture draws a dense graph at the image size with no label on a card, a label or a head', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}, dense()));

  await noError(page);
  const g = await geometryOf(picture);
  expect(g.cards).toHaveLength(9);
  expect(g.labels).toHaveLength(10);
  expectLabelsClear(g);
  expectArrowsJoin(g, dense());
});

test('architecture picture keeps two arrows between one pair, one each way, and their labels apart', async ({
  mount,
  page,
}) => {
  const data: ArchitectureData = {
    nodes: [
      { id: 'a', label: 'Alpha' },
      { id: 'b', label: 'Bravo' },
    ],
    edges: [
      { from: 'a', to: 'b', label: 'ask' },
      { from: 'b', to: 'a', label: 'answer' },
      { from: 'a', to: 'b', label: 'ask again' },
    ],
  };
  const picture = await draw(mount, page, fileOf({}, data));

  await noError(page);
  const g = await geometryOf(picture);
  expectLabelsClear(g);
  expectArrowsJoin(g, data);
  const starts = g.lines.map((l) => `${Math.round(l.start.x)},${Math.round(l.start.y)}`);
  expect(new Set(starts).size).toBe(3);
});

test('architecture picture draws a cycle and a box no arrow touches', async ({ mount, page }) => {
  const data: ArchitectureData = {
    nodes: [
      { id: 'a', label: 'Alpha' },
      { id: 'b', label: 'Bravo' },
      { id: 'c', label: 'Charlie' },
      { id: 'd', label: 'Alone' },
    ],
    edges: [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'c' },
      { from: 'c', to: 'a' },
    ],
  };
  const picture = await draw(mount, page, fileOf({}, data));

  await noError(page);
  const g = await geometryOf(picture);
  expect(g.cards).toHaveLength(4);
  expectArrowsJoin(g, data);
  await expect(drawn(picture).getByText('Alone')).toBeVisible();
});

test('architecture picture draws ids with spaces, quotes and object member names, and a group with a box of its id', async ({
  mount,
  page,
}) => {
  const data: ArchitectureData = {
    groups: [{ id: 'constructor', label: 'Inner' }],
    nodes: [
      { id: 'constructor', label: 'Ctor', group: 'constructor' },
      { id: 'my "box"', label: 'Quoted', group: 'constructor' },
      { id: '__proto__', label: 'Proto' },
    ],
    edges: [
      { from: 'my "box"', to: 'constructor' },
      { from: '__proto__', to: 'my "box"', label: 'to string' },
    ],
  };
  const picture = await draw(mount, page, fileOf({}, data));

  await noError(page);
  const g = await geometryOf(picture);
  expect(g.cards).toHaveLength(3);
  expect(g.groups).toHaveLength(1);
  expectArrowsJoin(g, data);
  // Both boxes of the group are inside its frame.
  for (const card of g.cards.slice(0, 2)) {
    expect(card.x).toBeGreaterThanOrEqual(g.groups[0]!.x);
    expect(card.y + card.height).toBeLessThanOrEqual(g.groups[0]!.y + g.groups[0]!.height + 1);
  }
});

test('architecture picture draws groups as frames around their boxes, with the title inside', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}, dense()));

  await noError(page);
  const g = await geometryOf(picture);
  const data = dense();
  data.groups!.forEach((group, i) => {
    const frame = g.groups[i]!;
    data.nodes.forEach((node, n) => {
      const card = g.cards[n]!;
      const inFrame =
        card.x >= frame.x &&
        card.y >= frame.y &&
        card.x + card.width <= frame.x + frame.width &&
        card.y + card.height <= frame.y + frame.height;
      expect(inFrame, `${node.label} in ${group.label}`).toBe(node.group === group.id);
    });
  });
  const title = await drawn(picture).getByText('Data', { exact: true }).boundingBox();
  const frame = g.groups[1]!;
  expect(title!.x).toBeGreaterThanOrEqual(frame.x);
  expect(title!.y + title!.height).toBeLessThanOrEqual(frame.y + 60);
});

test('architecture picture draws a dashed arrow dashed and the others solid', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf());

  const dashes = await picture
    .locator('[data-line]')
    .evaluateAll((lines) => lines.map((l) => getComputedStyle(l).strokeDasharray));
  expect(dashes.map((d) => d !== 'none')).toEqual([false, false, false, true]);
});

test('architecture picture follows the accent card colour and the quiet card in its own tone', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}, dense()));

  const tones = await picture.locator('[data-node]').evaluateAll((cards) =>
    cards.map((card) => ({
      tone: card.getAttribute('data-tone'),
      fill: getComputedStyle(card).backgroundColor,
      style: getComputedStyle(card).borderStyle,
    })),
  );
  const fills = (tone: string) => new Set(tones.filter((t) => t.tone === tone).map((t) => t.fill));
  expect(fills('normal').size).toBe(1);
  expect(fills('accent').size).toBe(1);
  expect(fills('quiet').size).toBe(1);
  expect([...fills('accent')][0]).not.toBe([...fills('normal')][0]);
  expect([...fills('quiet')][0]).not.toBe([...fills('normal')][0]);
  expect(tones.find((t) => t.tone === 'quiet')!.style).toBe('dashed');
  expect(tones.find((t) => t.tone === 'normal')!.style).toBe('solid');
});

test('architecture picture gives the diagram in words, with groups, boxes and each arrow with its direction', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}, dense()));

  const words = picture.locator('figcaption');
  await expect(words).toContainText('Group Clients holds Web, Mobile.');
  await expect(words).toContainText('Gateway points to Rates: quote.');
  await expect(words).toContainText('Rates points to Postgres: save.');
  await expect(words).toContainText('Rates sometimes points to Supplier: on a miss.');
  await noError(page);
});

test('architecture picture says failed with the reason when elkjs cannot be loaded, and does not hang', async ({
  mount,
  page,
}) => {
  let hit = 0;
  await page.route(/\/elk\.bundled[^/]*\.js/, (route) => {
    hit += 1;
    return route.abort();
  });
  await draw(mount, page, fileOf());

  expect(hit).toBeGreaterThan(0);
  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    /Rendering failed: the diagram could not be placed: .+/,
  );
});

test('architecture picture draws the new data and not the old when the file is replaced', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf());
  await expect(drawn(picture).getByText('Supplier API')).toBeVisible();

  await page.getByTestId('picture-file').setInputFiles(
    fileOf(
      {},
      {
        nodes: [
          { id: 'x', label: 'Harbour' },
          { id: 'y', label: 'Northwind' },
        ],
        edges: [{ from: 'x', to: 'y', label: 'ships' }],
      },
    ),
  );
  await expect(page.getByTestId('picture-page')).toHaveAttribute('data-settled', 'true');

  await expect(drawn(picture).getByText('Northwind')).toBeVisible();
  await expect(drawn(picture).getByText('Supplier API')).toHaveCount(0);
  await expect(picture.getByRole('figure')).toHaveAttribute('data-drawing', 'done');
  expect(await picture.locator('[data-node]').count()).toBe(2);
});

test('architecture picture measures a label in Cyrillic, Thai and Japanese after its font file has arrived', async ({
  mount,
  page,
}) => {
  const data: ArchitectureData = {
    nodes: [
      { id: 'a', label: 'Служба расчёта цен', detail: 'Кэш на пять минут' },
      { id: 'b', label: 'บริการราคา', detail: 'แคชห้านาที' },
      { id: 'c', label: '料金サービス', detail: '五分間のキャッシュ' },
    ],
    edges: [
      { from: 'a', to: 'b', label: 'запрос' },
      { from: 'b', to: 'c', label: 'ส่งต่อ' },
    ],
  };
  const picture = await draw(mount, page, fileOf({}, data));

  await noError(page);
  const fits = await picture.locator('[data-node]').evaluateAll((cards) =>
    cards.map((card) => {
      const inner = card.getBoundingClientRect();
      return [...card.querySelectorAll('span')]
        .filter((s) => s.children.length === 0 && s.textContent !== '')
        .every((s) => s.getBoundingClientRect().right <= inner.right - 10);
    }),
  );
  expect(fits).toEqual([true, true, true]);
});

test('architecture picture draws a small diagram in the middle of a wide slot', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      {},
      {
        nodes: [
          { id: 'a', label: 'Alpha' },
          { id: 'b', label: 'Bravo' },
        ],
        edges: [{ from: 'a', to: 'b' }],
      },
    ),
  );

  await noError(page);
  const g = await geometryOf(picture);
  const left = Math.min(...g.cards.map((c) => c.x)) - g.picture.x;
  const right = g.picture.x + g.picture.width - Math.max(...g.cards.map((c) => c.x + c.width));
  const top = Math.min(...g.cards.map((c) => c.y)) - g.picture.y;
  const bottom = g.picture.y + g.picture.height - Math.max(...g.cards.map((c) => c.y + c.height));
  expect(left).toBeCloseTo(right, 0);
  expect(top).toBeCloseTo(bottom, 0);
  expect(await scaleOf(picture)).toBeCloseTo(1, 5);
});

test('architecture picture is refused, not squeezed, when its text would end under 20 px', async ({
  mount,
  page,
}) => {
  await draw(mount, page, fileOf({ slot: 'column' }, full()));

  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    /Too much for this picture/,
  );
});

test('architecture picture applies the scale once: a card is its natural height times the scale, not the scale squared', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({ slot: 'image-points' }, dense()));

  const scale = await scaleOf(picture);
  expect(scale).toBeLessThan(0.9);
  expect(scale).toBeGreaterThan(0.3);
  const g = await geometryOf(picture);
  // 80 px is the height of a card with no second line.
  expect(g.cards[0]!.height).toBeCloseTo(80 * scale, 0);
  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    /Too much for this picture/,
  );
});

for (const palette of palettes.palettes) {
  for (const surface of ['light', 'dark'] as const) {
    test(`architecture picture's text reads at 4.5:1 and its arrows at 3:1 on the ${palette.name} palette, ${surface} surface`, async ({
      mount,
      page,
    }) => {
      const look = {
        ...sampleDeck.look,
        palette: { ...sampleDeck.look.palette, tokens: palette.tokens },
      };
      const picture = await draw(mount, page, fileOf({ look, surface }, dense()));

      await noError(page);
      const read = await picture.evaluate((root) => {
        const context = document.createElement('canvas').getContext('2d', {
          willReadFrequently: true,
        })!;
        const hex = (colour: string) => {
          context.clearRect(0, 0, 1, 1);
          context.fillStyle = colour;
          context.fillRect(0, 0, 1, 1);
          const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
          return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
        };
        const ground = hex(getComputedStyle(root).backgroundColor);
        const pairs: { what: string; fore: string; back: string }[] = [];
        for (const card of root.querySelectorAll('[data-node]')) {
          const back = hex(getComputedStyle(card).backgroundColor);
          const tone = card.getAttribute('data-tone')!;
          for (const span of card.querySelectorAll('span'))
            if (
              span.children.length === 0 &&
              span.textContent !== '' &&
              span.getAttribute('aria-hidden') === null
            )
              pairs.push({
                what: `${tone} card "${span.textContent}"`,
                fore: hex(getComputedStyle(span).color),
                back,
              });
        }
        for (const frame of root.querySelectorAll('[data-group]')) {
          const back = hex(getComputedStyle(frame).backgroundColor);
          const title = frame.querySelector('span')!;
          pairs.push({ what: 'group title', fore: hex(getComputedStyle(title).color), back });
          pairs.push({ what: 'group on the picture', fore: back, back: ground });
        }
        for (const label of root.querySelectorAll('[data-edge-label]'))
          pairs.push({
            what: `label "${label.textContent}"`,
            fore: hex(getComputedStyle(label).color),
            back: hex(getComputedStyle(label).backgroundColor),
          });
        const stroke = hex(getComputedStyle(root.querySelector('[data-line]')!).stroke);
        const frames = [...root.querySelectorAll('[data-group]')].map((f) =>
          hex(getComputedStyle(f).backgroundColor),
        );
        return { pairs, stroke, grounds: [ground, ...frames] };
      });
      expect(read.pairs.length).toBeGreaterThan(20);
      for (const { what, fore, back } of read.pairs) {
        if (what === 'group on the picture') continue;
        expect(contrastRatio(fore, back), `${what}: ${fore} on ${back}`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
      for (const ground of read.grounds)
        expect(
          contrastRatio(read.stroke, ground),
          `arrow ${read.stroke} on ${ground}`,
        ).toBeGreaterThanOrEqual(3);
    });
  }
}

test('screenshot: architecture picture on a light slide', async ({ mount, page }) => {
  const picture = await draw(mount, page, fileOf());
  await expect(picture).toHaveScreenshot('architecture-light.png');
});

test('screenshot: architecture picture on a dark slide', async ({ mount, page }) => {
  const picture = await draw(mount, page, fileOf({ surface: 'dark' }));
  await expect(picture).toHaveScreenshot('architecture-dark.png');
});

test('screenshot: architecture picture on the Midnight palette with the light surface', async ({
  mount,
  page,
}) => {
  const midnight = palettes.palettes.find((p) => p.name === 'midnight')!;
  const look = {
    ...sampleDeck.look,
    palette: { ...sampleDeck.look.palette, tokens: midnight.tokens },
  };
  const picture = await draw(mount, page, fileOf({ look }, dense()));
  await expect(picture).toHaveScreenshot('architecture-midnight.png');
});

test('screenshot: architecture picture top to bottom with groups', async ({ mount, page }) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      { slot: 'image-right' },
      {
        direction: 'down',
        groups: [{ id: 'svc', label: 'Services' }],
        nodes: [
          { id: 'web', label: 'Web app', icon: 'terminal' },
          { id: 'a', label: 'Search', icon: 'search', group: 'svc' },
          { id: 'b', label: 'Rates', icon: 'ticket', tone: 'accent', group: 'svc' },
          { id: 'db', label: 'Postgres', icon: 'database' },
        ],
        edges: [
          { from: 'web', to: 'a', label: 'query' },
          { from: 'web', to: 'b', label: 'quote' },
          { from: 'b', to: 'db', label: 'read' },
        ],
      },
    ),
  );
  await expect(picture).toHaveScreenshot('architecture-down.png');
});

test('screenshot: architecture picture with a dense graph on a dark slide', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({ surface: 'dark' }, dense()));
  await expect(picture).toHaveScreenshot('architecture-dense-dark.png');
});

test('screenshot: architecture picture with a dense graph', async ({ mount, page }) => {
  const picture = await draw(mount, page, fileOf({}, dense()));
  await expect(picture).toHaveScreenshot('architecture-dense.png');
});

test('screenshot: architecture picture small, in a column', async ({ mount, page }) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      { slot: 'column' },
      {
        direction: 'down',
        nodes: [
          { id: 'a', label: 'Web app', icon: 'terminal' },
          { id: 'b', label: 'Rates', icon: 'ticket', tone: 'accent' },
          { id: 'c', label: 'Redis', icon: 'bolt' },
        ],
        edges: [
          { from: 'a', to: 'b', label: 'GraphQL' },
          { from: 'b', to: 'c', label: 'read first' },
        ],
      },
    ),
  );
  await expect(picture).toHaveScreenshot('architecture-column.png');
});

const SHOTS: [string, ArchitectureData, string][] = [
  [
    'a box with 8 arrows',
    {
      nodes: [
        ...['Orders', 'Rates', 'Search', 'Stock'].map((n) => ({ id: n, label: n })),
        { id: 'Prices', label: 'Prices', tone: 'accent' as const },
      ],
      edges: ['Orders', 'Rates', 'Search', 'Stock', 'Orders', 'Rates', 'Search', 'Stock'].map(
        (from, i) => ({ from, to: 'Prices', label: i < 4 ? 'read' : 'write' }),
      ),
    },
    'image',
  ],
  [
    'the first review example, down with a group',
    {
      direction: 'down',
      groups: [{ id: 's', label: 'Services' }],
      nodes: [
        { id: 'Web', label: 'Web' },
        { id: 'Orders', label: 'Orders', group: 's' },
        { id: 'Prices', label: 'Prices', group: 's' },
        { id: 'Audit', label: 'Audit' },
      ],
      edges: [
        { from: 'Web', to: 'Orders', label: 'call' },
        { from: 'Orders', to: 'Prices', label: 'read first' },
        { from: 'Orders', to: 'Audit', label: 'records' },
        { from: 'Audit', to: 'Prices', label: 'ask' },
      ],
    },
    'image-right',
  ],
  [
    'the second review example, a title an arrow would cross',
    {
      direction: 'down',
      groups: [{ id: 'b', label: 'Back-end services' }],
      nodes: [
        { id: 'Search', label: 'Search' },
        { id: 'Mobile', label: 'Mobile', group: 'b' },
        { id: 'Audit log', label: 'Audit log', group: 'b' },
        { id: 'Rates', label: 'Rates' },
      ],
      edges: [
        { from: 'Search', to: 'Mobile', label: 'GraphQL' },
        { from: 'Mobile', to: 'Audit log', label: 'query' },
        { from: 'Audit log', to: 'Rates', label: 'GraphQL' },
      ],
    },
    'image-right',
  ],
  [
    'a seeded graph of 8 boxes, 1',
    {
      direction: 'down',
      nodes: [
        { id: 'n0', label: 'read get' },
        { id: 'n1', label: 'queue cache' },
        { id: 'n2', label: 'rates p', detail: 'subscribe' },
        { id: 'n3', label: 'query', icon: 'globe' },
        { id: 'n4', label: 'event eve' },
        { id: 'n5', label: 'query' },
        { id: 'n6', label: 'subsc', icon: 'globe' },
        { id: 'n7', label: 'audit', detail: 'queue store' },
      ],
      edges: [
        { from: 'n5', to: 'n4', label: 'cache' },
        { from: 'n0', to: 'n6', label: 'event c' },
        { from: 'n5', to: 'n4', label: 'get' },
        { from: 'n0', to: 'n7', label: 'event re' },
        { from: 'n0', to: 'n4' },
        { from: 'n4', to: 'n7', label: 'search' },
        { from: 'n5', to: 'n3', label: 'event' },
        { from: 'n1', to: 'n7', label: 'rates' },
      ],
    },
    'image',
  ],
  [
    'a seeded graph of 9 boxes, 2',
    {
      direction: 'right',
      nodes: [
        { id: 'n0', label: 'read' },
        { id: 'n1', label: 'sub', icon: 'globe', detail: 'audit' },
        { id: 'n2', label: 'event stor', detail: 'audit subscribe' },
        { id: 'n3', label: 'subscribe wr' },
        { id: 'n4', label: 'ask store', detail: 'query queue' },
        { id: 'n5', label: 'search queu', icon: 'globe' },
        { id: 'n6', label: 'update' },
        { id: 'n7', label: 'get', detail: 'update' },
        { id: 'n8', label: 'audit record' },
      ],
      edges: [
        { from: 'n1', to: 'n7', label: 'store' },
        { from: 'n8', to: 'n0' },
        { from: 'n3', to: 'n2', label: 'query' },
        { from: 'n5', to: 'n6', label: 'event audit' },
        { from: 'n2', to: 'n3', label: 'queue' },
        { from: 'n3', to: 'n7', label: 'cache' },
        { from: 'n3', to: 'n5', label: 'stock ' },
        { from: 'n3', to: 'n5', label: 'queue' },
        { from: 'n7', to: 'n4', label: 'rates subscrib' },
        { from: 'n4', to: 'n5', label: 'orders' },
        { from: 'n5', to: 'n6', label: 'cac' },
        { from: 'n8', to: 'n0', label: 'audit' },
      ],
    },
    'image',
  ],
  [
    'a seeded graph of 10 boxes, 3',
    {
      direction: 'right',
      nodes: [
        { id: 'n0', label: 'rates' },
        { id: 'n1', label: 'cache', icon: 'globe', detail: 'cache' },
        { id: 'n2', label: 'store rates', detail: 'orders ca' },
        { id: 'n3', label: 'rates', icon: 'globe', detail: 'records write' },
        { id: 'n4', label: 'search updat' },
        { id: 'n5', label: 'get rates' },
        { id: 'n6', label: 'read query' },
        { id: 'n7', label: 'even' },
        { id: 'n8', label: 'subsc' },
        { id: 'n9', label: 'get', icon: 'globe' },
      ],
      edges: [
        { from: 'n1', to: 'n6', label: 'subsc' },
        { from: 'n2', to: 'n0' },
        { from: 'n1', to: 'n5', label: 'price' },
        { from: 'n2', to: 'n6', label: 'rates get' },
        { from: 'n3', to: 'n1' },
        { from: 'n8', to: 'n4', label: 'queue' },
        { from: 'n0', to: 'n1', label: 'get sub' },
        { from: 'n2', to: 'n0', label: 'ask' },
        { from: 'n4', to: 'n0', label: 'orders' },
        { from: 'n0', to: 'n4', label: 'upda' },
        { from: 'n5', to: 'n9', label: 'ask' },
      ],
    },
    'image',
  ],
];
for (const [title, data, slot] of SHOTS) {
  test(`screenshot: architecture picture, ${title}`, async ({ mount, page }) => {
    const picture = await draw(mount, page, fileOf({ slot }, data));
    await expect(picture).toHaveScreenshot(`architecture-${title.replace(/[^a-z0-9]+/g, '-')}.png`);
  });
}
