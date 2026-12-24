// @vitest-environment node
import Elk from 'elkjs/lib/elk.bundled.js';
import { describe, expect, it } from 'vitest';
import iconsJson from '@contracts/icons.json' with { type: 'json' };
import { measureSizes, place, type Elk as ElkLike, type Placed } from './architecture/layout';
import { straightened } from './architecture/tidy';
import { placeTitle } from './architecture/titles';
import type { ArchitectureData, Point, Rect } from './architecture/types';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

// Estimated text widths, as there is no canvas here: close enough to place the same way.
const PER = { label: 0.58 * 26, detail: 0.5 * 22, edge: 0.52 * 22, group: 0.58 * 22 } as const;
const estimate = (_family: string, role: keyof typeof PER, text: string) => text.length * PER[role];
const elk = new Elk() as unknown as ElkLike;
const placed = (data: ArchitectureData) => place(elk, data, measureSizes(data, 'x', estimate));

const samples = (route: Point[]): Point[] =>
  route.slice(1).flatMap((b, i) => {
    const a = route[i]!;
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2));
    return Array.from({ length: steps + 1 }, (_, s) => ({
      x: a.x + ((b.x - a.x) * s) / steps,
      y: a.y + ((b.y - a.y) * s) / steps,
    }));
  });
const inside = (p: Point, r: Rect, by = 0) =>
  p.x > r.x - by && p.x < r.x + r.width + by && p.y > r.y - by && p.y < r.y + r.height + by;
const away = (r: Rect, route: Point[]) =>
  Math.min(
    ...samples(route).map((q) =>
      Math.hypot(
        Math.max(r.x - q.x, 0, q.x - r.x - r.width),
        Math.max(r.y - q.y, 0, q.y - r.y - r.height),
      ),
    ),
  );

// What is wrong with a drawing, counted: each count must be 0.
function faults(placed: Placed) {
  const routes = placed.edges.map((e) => e.points);
  const walked = routes.map(samples);
  const count = {
    labelOnOrNearerAnotherArrow: 0,
    labelAcrossAFrame: 0,
    arrowThroughATitle: 0,
    arrowThroughACard: 0,
    arrowThroughAHead: 0,
    headsCloserThanTheirSize: 0,
    headShorterThanItself: 0,
    slope: 0,
    jog: 0,
  };
  placed.edges.forEach((e, i) => {
    const label = e.label;
    if (label === undefined) return;
    const own = away(label, routes[i]!);
    if (routes.some((r, j) => j !== i && away(label, r) <= own))
      count.labelOnOrNearerAnotherArrow++;
    for (const f of placed.groups) {
      const overlap =
        label.x < f.x + f.width &&
        f.x < label.x + label.width &&
        label.y < f.y + f.height &&
        f.y < label.y + label.height;
      const whole =
        label.x >= f.x &&
        label.y >= f.y &&
        label.x + label.width <= f.x + f.width &&
        label.y + label.height <= f.y + f.height;
      if (overlap && !whole) count.labelAcrossAFrame++;
    }
  });
  for (const title of placed.titles)
    if (walked.some((w) => w.some((q) => inside(q, title, 2)))) count.arrowThroughATitle++;
  for (const w of walked)
    if (placed.nodes.some((n) => w.some((q) => inside(q, n, -3)))) count.arrowThroughACard++;
  const heads = routes.map((r) => {
    const tip = r[r.length - 1]!;
    const before = r[r.length - 2]!;
    const length = Math.hypot(tip.x - before.x, tip.y - before.y) || 1;
    return { tip, ux: (tip.x - before.x) / length, uy: (tip.y - before.y) / length, length };
  });
  heads.forEach((h, i) => {
    if (h.length < 13) count.headShorterThanItself++;
    walked.forEach((w, j) => {
      if (
        i !== j &&
        w.some((q) => {
          const dx = h.tip.x - q.x;
          const dy = h.tip.y - q.y;
          const along = dx * h.ux + dy * h.uy;
          return along > 1 && along < 13 && Math.abs(-dx * h.uy + dy * h.ux) < 9;
        })
      )
        count.arrowThroughAHead++;
    });
    heads.slice(i + 1).forEach((o) => {
      if (Math.hypot(h.tip.x - o.tip.x, h.tip.y - o.tip.y) < 16) count.headsCloserThanTheirSize++;
    });
  });
  for (const r of routes) {
    for (let i = 1; i < r.length; i++) {
      if (Math.abs(r[i]!.x - r[i - 1]!.x) > 0.01 && Math.abs(r[i]!.y - r[i - 1]!.y) > 0.01) {
        count.slope++;
        break;
      }
    }
    for (let i = 1; i < r.length - 2; i++) {
      const step = Math.hypot(r[i + 1]!.x - r[i]!.x, r[i + 1]!.y - r[i]!.y);
      if (step > 0 && step <= 6) {
        count.jog++;
        break;
      }
    }
  }
  return count;
}
const clean = {
  labelOnOrNearerAnotherArrow: 0,
  labelAcrossAFrame: 0,
  arrowThroughATitle: 0,
  arrowThroughACard: 0,
  arrowThroughAHead: 0,
  headsCloserThanTheirSize: 0,
  headShorterThanItself: 0,
  slope: 0,
  jog: 0,
};

const boxes = (...names: string[]) => names.map((n) => ({ id: n, label: n }));

describe('architecture layout', () => {
  it('place_WhenALabelCouldSitOnAnotherArrowBesideAGroup_ShouldKeepItOffTheOtherArrow', async () => {
    const data: ArchitectureData = {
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
    };
    expect(faults(await placed(data))).toEqual(clean);
  });

  it('place_WhenTwoBoxesHaveSeveralLabelledArrowsDown_ShouldKeepEachLabelOnItsOwnArrow', async () => {
    const data: ArchitectureData = {
      direction: 'down',
      nodes: boxes('Mobile', 'Postgres', 'Supplier'),
      edges: [
        { from: 'Mobile', to: 'Postgres', label: 'get price' },
        { from: 'Mobile', to: 'Supplier', label: 'on a miss' },
        { from: 'Postgres', to: 'Mobile', label: 'get price' },
        { from: 'Postgres', to: 'Mobile', label: 'write' },
      ],
    };
    expect(faults(await placed(data))).toEqual(clean);
  });

  it('place_WhenAnArrowRunsBesideAGroupsTitle_ShouldMoveTheTitleOffTheArrow', async () => {
    const data: ArchitectureData = {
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
    };
    expect(faults(await placed(data))).toEqual(clean);
  });

  for (const arrows of [4, 8]) {
    it(`place_When${arrows}ArrowsMeetOneBox_ShouldKeepTheirHeadsApart`, async () => {
      const names = ['Orders', 'Rates', 'Search', 'Stock'];
      const data: ArchitectureData = {
        direction: 'right',
        nodes: boxes(...names, 'Prices'),
        edges: Array.from({ length: arrows }, (_, i) => ({ from: names[i % 4]!, to: 'Prices' })),
      };
      const result = await placed(data);
      expect(faults(result)).toEqual(clean);
      // Each head has 22 px of the card's side, not the 16 px of its own size.
      const tips = result.edges.map((e) => e.points[e.points.length - 1]!.y).sort((a, b) => a - b);
      tips.slice(1).forEach((y, i) => expect(y - tips[i]!).toBeGreaterThanOrEqual(22));
    });
  }

  it('place_WhenThreeBoxesHaveThreeArrowsWithLongLabelsDown_ShouldPlaceEveryLabel', async () => {
    const data: ArchitectureData = {
      direction: 'down',
      nodes: boxes('nub', 'oei', 'aadr').map((n) => ({ ...n, icon: 'globe' })),
      edges: [
        { from: 'nub', to: 'oei', label: 'gaontasgi' },
        { from: 'nub', to: 'aadr', label: 'uoteaei' },
        { from: 'nub', to: 'aadr', label: 'sdtnfga' },
      ],
    };
    const result = await placed(data);
    expect(result.edges.every((e) => e.label !== undefined)).toBe(true);
    expect(faults(result)).toEqual(clean);
  });

  it('place_WhenNoPlaceIsFreeForALabel_ShouldNameTheLabelsPathTheLabelAndWhatToChange', async () => {
    const data: ArchitectureData = {
      nodes: boxes('A', 'B'),
      edges: [{ from: 'A', to: 'B', label: 'query' }],
    };
    // A layout engine that puts the boxes 40 px apart and reserves nothing for the label.
    const tight: ElkLike = {
      layout: (graph) =>
        Promise.resolve({
          ...graph,
          children: graph.children?.map((c, i) => ({ ...c, x: i * 220, y: 0 })),
          edges: [
            {
              id: 'e0',
              sources: ['n:A'],
              targets: ['n:B'],
              sections: [{ id: 's', startPoint: { x: 180, y: 40 }, endPoint: { x: 220, y: 40 } }],
            },
          ],
        } as never),
    };
    await expect(place(tight, data, measureSizes(data, 'x', estimate))).rejects.toThrow(
      'data.edges[0].label: no room for "query": shorten it, or drop a label between "A" and "B"',
    );
  });

  it('place_WhenARequestAndItsResponseAreListedBrowserFirst_ShouldPutTheBrowserFirstColumn', async () => {
    const data: ArchitectureData = {
      nodes: boxes('Browser', 'Server', 'Store'),
      edges: [
        { from: 'Browser', to: 'Server', label: 'request' },
        { from: 'Server', to: 'Store', label: 'read' },
        { from: 'Server', to: 'Browser', label: 'response' },
      ],
    };
    const result = await placed(data);
    expect(result.nodes[0]!.x).toBeLessThan(result.nodes[1]!.x);
    expect(result.nodes[1]!.x).toBeLessThan(result.nodes[2]!.x);
  });

  it('straightened_WhenAnArrowJogsByAFewPixelsNextToACard_ShouldSlideItsEndAlongTheCardAndNeverOffIt', () => {
    const from = { x: 0, y: 0, width: 180, height: 80 };
    const to = { x: 400, y: 0, width: 180, height: 80 };
    const jog = [
      { x: 180, y: 40 },
      { x: 300, y: 40 },
      { x: 300, y: 43 },
      { x: 400, y: 43 },
    ];
    const [route] = straightened([jog], [{ from, to }], [from, to]);
    expect(route).toEqual([
      { x: 180, y: 43 },
      { x: 400, y: 43 },
    ]);
    // The end stays on the card's edge, never inside a corner.
    expect(route![0]!.x).toBe(from.x + from.width);
    // With the card's corner in the way the arrow stays as elkjs drew it.
    const corner = [
      { x: 180, y: 10 },
      { x: 300, y: 10 },
      { x: 300, y: 13 },
      { x: 400, y: 13 },
    ];
    const [kept] = straightened([corner], [{ from, to }], [from, to]);
    expect(kept![0]!.y).toBeGreaterThanOrEqual(0);
    expect(kept!.length).toBeGreaterThan(2);
  });

  it('straightened_WhenAnArrowJogsByUpToFourteenPixels_ShouldRunStraightAndLeaveALongerStepAlone', () => {
    const from = { x: 0, y: 0, width: 180, height: 120 };
    const to = { x: 400, y: 0, width: 180, height: 120 };
    const stepOf = (by: number) => [
      { x: 180, y: 40 },
      { x: 300, y: 40 },
      { x: 300, y: 40 + by },
      { x: 400, y: 40 + by },
    ];
    const [short] = straightened([stepOf(11)], [{ from, to }], [from, to]);
    expect(short).toEqual([
      { x: 180, y: 51 },
      { x: 400, y: 51 },
    ]);
    const [long] = straightened([stepOf(16)], [{ from, to }], [from, to]);
    expect(long).toHaveLength(4);
  });

  it('placeTitle_WhenAnArrowRunsDownBesideTheTitle_ShouldKeepTheTitleTenPixelsFromTheHeadWhereThereIsRoom', () => {
    const frame = { x: 0, y: 0, width: 400, height: 300 };
    // An arrow down at x = 40, whose head reaches 8 px each side of it.
    const arrow = [
      { x: 40, y: 0 },
      { x: 40, y: 100 },
    ];
    const { rect, clear } = placeTitle(frame, 100, [arrow], false);
    expect(clear).toBe(true);
    expect(rect.x - (40 + 8)).toBeGreaterThanOrEqual(10);
    // With room for less, the title takes the 4 px it had: it is still clear of the arrow.
    const narrow = { x: 0, y: 0, width: 130, height: 300 };
    const left = [
      { x: 30, y: 0 },
      { x: 30, y: 100 },
    ];
    const tight = placeTitle(narrow, 60, [left], false);
    expect(tight.clear).toBe(true);
    expect(tight.rect.x).toBeGreaterThanOrEqual(30 + 12);
  });

  it('place_WhenRandomGraphsAreLaidOut_ShouldHaveNoneOfTheFaults', async () => {
    let refused = 0;
    const total: Record<string, number> = {};
    for (let seed = 1; seed <= 60; seed++) {
      const data = randomGraph(seed);
      let result: Placed;
      try {
        result = await placed(data);
      } catch {
        refused++;
        continue;
      }
      for (const [name, n] of Object.entries(faults(result))) total[name] = (total[name] ?? 0) + n;
    }
    expect(refused).toBeLessThanOrEqual(1);
    expect(Object.values(total).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1);
    expect(total.labelOnOrNearerAnotherArrow ?? 0).toBe(0);
    expect(total.arrowThroughATitle ?? 0).toBe(0);
    expect(total.headsCloserThanTheirSize ?? 0).toBe(0);
  }, 60000);

  it('guide_WhenItListsTheIconNames_ShouldListEveryNameInIconsJson', () => {
    const guide = fs.readFileSync(
      new URL('../../../../contracts/pictures/architecture.md', import.meta.url),
      'utf8',
    );
    const listed = /<!-- icons -->([\s\S]*?)<!-- \/icons -->/.exec(guide)?.[1] ?? '';
    const names = [...listed.matchAll(/`([a-z0-9-]+)`/g)].map((m) => m[1]);
    expect(names.sort()).toEqual(iconsJson.icons.map((i) => i.name).sort());
  });
});

// A seeded graph of 2 to 7 boxes, a third with groups, every arrow labelled, in either direction.
function randomGraph(seed: number): ArchitectureData {
  let a = seed * 7919;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  const words = [
    'get price',
    'read',
    'write',
    'call',
    'query',
    'store',
    'records',
    'ask',
    'event',
    'update',
  ];
  const n = int(2, 7);
  const nodes = Array.from({ length: n }, (_, i) => ({
    id: `n${i}`,
    label: `Box ${i}`,
    ...(next() < 0.5 ? { icon: 'globe' } : {}),
  })) as ArchitectureData['nodes'];
  const grouped = n >= 4 && next() < 0.4;
  if (grouped) {
    nodes[0]!.group = 'g';
    nodes[1]!.group = 'g';
  }
  const edges = Array.from({ length: int(1, Math.min(8, n + 2)) }, () => {
    const from = int(0, n - 1);
    const to = (from + int(1, n - 1)) % n;
    return { from: `n${from}`, to: `n${to}`, label: words[int(0, words.length - 1)]! };
  });
  return {
    direction: next() < 0.5 ? 'right' : 'down',
    ...(grouped ? { groups: [{ id: 'g', label: 'Group' }] } : {}),
    nodes,
    edges,
  };
}
