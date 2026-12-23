import type { ElkExtendedEdge, ElkLabel, ElkNode } from 'elkjs/lib/elk-api';
import type { ArchitectureData, Point, Rect } from './types';
import { NoRoomForLabel, placeLabels } from './labels';
import { GROUP_TITLE, placeTitle } from './titles';
import { straightened } from './tidy';
import { widthOf as measureWidth, type TextRole } from './measure';

// The sizes of the cards, in slide pixels, before the diagram is scaled to its slot.
export const CARD = {
  padX: 18,
  tile: 48,
  gap: 12,
  heightPlain: 80,
  heightDetail: 104,
  slack: 6,
} as const;
// elkjs does not hand these down: a group is laid out with its own options, so each group gets the same ones.
const SPACING = {
  'elk.layered.spacing.nodeNodeBetweenLayers': '36',
  'elk.spacing.nodeNode': '34',
  'elk.spacing.edgeNode': '26',
  'elk.spacing.edgeEdge': '22',
  'elk.layered.spacing.edgeNodeBetweenLayers': '26',
  'elk.layered.spacing.edgeEdgeBetweenLayers': '18',
  'elk.spacing.edgeLabel': '6',
};
const GROUP_PAD = { top: 56, side: 20, bottom: 20 };
// A group whose title sits on its bottom edge has its tall padding there.
const GROUP_PAD_BOTTOM_TITLE = { top: 20, bottom: 56 };
// The room an arrow's end needs along a card's side: heads are 16 tall, so ends are at least this far apart.
const PER_ARROW = 22;
const PASSES = 6;
// A frame whose title no stretch is clear for is widened by the title's width and this much, at most twice.
const WIDEN = 32;
const LABEL_PAD_X = 12;
const LABEL_HEIGHT = 34;

export type Placed = {
  width: number;
  height: number;
  nodes: Rect[];
  groups: Rect[];
  titles: Rect[];
  edges: { points: Point[]; label?: Rect }[];
};

// What elkjs offers, as far as the layout needs it, so a test can give it a fake.
export type Elk = { layout(graph: ElkNode): Promise<ElkNode> };

export type Sizes = {
  nodeWidth: number;
  nodeHeight: number;
  groupLabelWidths: number[];
  edgeLabelWidths: (number | undefined)[];
};

// The sizes of every card, label and group title, measured in the face now loaded. Every card is as wide as the widest
// needs and as tall as the tallest, so a column of cards is tidy.
export function measureSizes(
  data: ArchitectureData,
  family: string,
  widthOf: (family: string, role: TextRole, text: string) => number = measureWidth,
): Sizes {
  const hasDetail = data.nodes.some((n) => n.detail !== undefined);
  const widest = Math.max(
    ...data.nodes.map((n) => {
      const text = Math.max(
        widthOf(family, 'label', n.label),
        n.detail === undefined ? 0 : widthOf(family, 'detail', n.detail),
      );
      const tile = n.icon === undefined ? 0 : CARD.tile + CARD.gap;
      return CARD.padX * 2 + tile + text + CARD.slack;
    }),
  );
  return {
    nodeWidth: Math.ceil(Math.max(widest, 180)),
    nodeHeight: hasDetail ? CARD.heightDetail : CARD.heightPlain,
    groupLabelWidths: (data.groups ?? []).map((g) => widthOf(family, 'group', g.label)),
    edgeLabelWidths: data.edges.map((e) =>
      e.label === undefined ? undefined : widthOf(family, 'edge', e.label),
    ),
  };
}

export const edgeLabelWidth = (textWidth: number) => Math.ceil(textWidth + LABEL_PAD_X * 2 + 2);
export const EDGE_LABEL_HEIGHT = LABEL_HEIGHT;

const nodeId = (id: string) => `n:${id}`;
const groupId = (id: string) => `g:${id}`;

type Side = 'left' | 'right' | 'top' | 'bottom';
// The side of a card a route's end is on: the nearest edge.
function sideOf(p: Point, r: Rect): Side {
  const d: [Side, number][] = [
    ['left', Math.abs(p.x - r.x)],
    ['right', Math.abs(p.x - (r.x + r.width))],
    ['top', Math.abs(p.y - r.y)],
    ['bottom', Math.abs(p.y - (r.y + r.height))],
  ];
  return d.sort((a, b) => a[1] - b[1])[0]![0];
}

// Places the cards, group frames, arrows and arrow labels with elkjs (the layered algorithm, the groups nested). The ids
// are given to elkjs with a prefix, so an id such as "constructor", or a group and a node with one id, cannot clash.
// A card grows to give each arrow end on its busiest side PER_ARROW, and a group whose title would be crossed by an arrow
// along its top gets the title on its bottom edge: either is found after a layout and the graph is laid out again.
export async function place(elk: Elk, data: ArchitectureData, sizes: Sizes): Promise<Placed> {
  const groups = data.groups ?? [];
  const grown = new Map<string, { width: number; height: number }>();
  const atBottom = new Set<number>();
  const widened = new Map<number, number>();
  const hasGroups = groups.length > 0;
  const size = (id: string) =>
    grown.get(id) ?? { width: sizes.nodeWidth, height: sizes.nodeHeight };
  const minWidth = (i: number, side: number) => {
    const w = sizes.groupLabelWidths[i] ?? 0;
    return Math.ceil(w + side * 2 + (widened.get(i) ?? 0) * (w + WIDEN));
  };
  // The title as the group's own label, so elkjs makes the frame wide enough to hold it.
  const titleLabel = (i: number): ElkLabel => ({
    text: groups[i]?.label ?? '',
    width: minWidth(i, 0),
    height: GROUP_TITLE.height,
  });
  const card = (id: string): ElkNode => ({ id: nodeId(id), ...size(id) });
  // The children in the order of the data: a group stands where its first box is.
  const seen = new Set<string>();
  const children: ElkNode[] = [];
  for (const n of data.nodes) {
    if (n.group === undefined) children.push(card(n.id));
    else if (!seen.has(n.group)) {
      seen.add(n.group);
      const i = groups.findIndex((g) => g.id === n.group);
      const pad = atBottom.has(i) ? { ...GROUP_PAD, ...GROUP_PAD_BOTTOM_TITLE } : GROUP_PAD;
      children.push({
        id: groupId(n.group),
        labels: [titleLabel(i)],
        layoutOptions: {
          ...SPACING,
          'elk.padding': `[top=${pad.top},left=${pad.side},bottom=${pad.bottom},right=${pad.side}]`,
          'elk.nodeSize.constraints': 'NODE_LABELS MINIMUM_SIZE',
          'elk.nodeLabels.placement': '[H_LEFT, V_TOP, INSIDE]',
          'elk.nodeSize.minimum': `(${minWidth(i, pad.side)}, 0)`,
        },
        children: data.nodes.filter((m) => m.group === n.group).map((m) => card(m.id)),
      });
    }
  }
  const graph = (): ElkNode => ({
    id: 'root',
    layoutOptions: {
      ...SPACING,
      'elk.algorithm': 'layered',
      'elk.direction': data.direction === 'down' ? 'DOWN' : 'RIGHT',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      ...(hasGroups ? {} : { 'elk.layered.cycleBreaking.strategy': 'MODEL_ORDER' }),
      'elk.padding': '[top=10,left=10,bottom=10,right=10]',
    },
    children: JSON.parse(JSON.stringify(children)) as ElkNode[],
    edges: data.edges.map((e, i): ElkExtendedEdge => {
      const textWidth = sizes.edgeLabelWidths[i];
      return {
        id: `e${i}`,
        sources: [nodeId(e.from)],
        targets: [nodeId(e.to)],
        labels:
          textWidth === undefined
            ? []
            : [{ text: e.label ?? '', width: edgeLabelWidth(textWidth), height: LABEL_HEIGHT }],
      };
    }),
  });

  let result!: {
    nodes: Rect[];
    frames: Rect[];
    routes: Point[][];
    reserved: (Rect | undefined)[];
    titles: Rect[];
  };
  for (let pass = 0; pass < PASSES; pass += 1) {
    // Rebuild the groups' padding for this pass.
    for (const child of children) {
      const i = groups.findIndex((g) => groupId(g.id) === child.id);
      if (i < 0) continue;
      const pad = atBottom.has(i) ? { ...GROUP_PAD, ...GROUP_PAD_BOTTOM_TITLE } : GROUP_PAD;
      child.layoutOptions = {
        ...child.layoutOptions,
        'elk.padding': `[top=${pad.top},left=${pad.side},bottom=${pad.bottom},right=${pad.side}]`,
        'elk.nodeSize.minimum': `(${minWidth(i, pad.side)}, 0)`,
      };
      child.labels = [titleLabel(i)];
      for (const inner of child.children ?? []) Object.assign(inner, size(inner.id.slice(2)));
    }
    for (const child of children)
      if (!child.children) Object.assign(child, size(child.id.slice(2)));

    const done = await elk.layout(graph());

    // Positions in elkjs are relative to the parent: add them up.
    const origin = new Map<string, Point>([['root', { x: 0, y: 0 }]]);
    const rects = new Map<string, Rect>();
    const walk = (parent: ElkNode, at: Point) => {
      for (const child of parent.children ?? []) {
        const x = at.x + (child.x ?? 0);
        const y = at.y + (child.y ?? 0);
        origin.set(child.id, { x, y });
        rects.set(child.id, {
          x: Math.round(x),
          y: Math.round(y),
          width: Math.round(child.width ?? 0),
          height: Math.round(child.height ?? 0),
        });
        walk(child, { x, y });
      }
    };
    walk(done, { x: 0, y: 0 });
    const rectOf = (id: string): Rect => {
      const rect = rects.get(id);
      if (rect === undefined) throw new Error(`the layout placed nothing for ${id}`);
      return rect;
    };
    const reserved: (Rect | undefined)[] = [];
    const raw = data.edges.map((_, i) => {
      const edge = (done.edges ?? []).find((e) => e.id === `e${i}`) as ElkExtendedEdge | undefined;
      const section = edge?.sections?.[0];
      if (edge === undefined || section === undefined)
        throw new Error(`the layout drew no route for edge ${i}`);
      const at = origin.get(edge.container ?? 'root') ?? { x: 0, y: 0 };
      const label = edge.labels?.[0];
      reserved.push(
        label?.x === undefined || label.y === undefined
          ? undefined
          : {
              x: Math.round(at.x + label.x),
              y: Math.round(at.y + label.y),
              width: label.width ?? 0,
              height: label.height ?? 0,
            },
      );
      return [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map(
        (p): Point => ({ x: Math.round(p.x + at.x), y: Math.round(p.y + at.y) }),
      );
    });
    const nodes = data.nodes.map((n) => rectOf(nodeId(n.id)));
    const frames = groups.map((g) => rectOf(groupId(g.id)));
    const index = (id: string) => data.nodes.findIndex((n) => n.id === id);
    const routes = straightened(
      raw,
      data.edges.map((e) => ({ from: nodes[index(e.from)]!, to: nodes[index(e.to)]! })),
      nodes,
    );

    // How many arrow ends each side of each card holds, and so how big the card has to be.
    const ends = new Map<string, number>();
    routes.forEach((r, i) => {
      for (const [p, id] of [
        [r[0]!, data.edges[i]!.from],
        [r[r.length - 1]!, data.edges[i]!.to],
      ] as const) {
        const side = sideOf(p, nodes[index(id)]!);
        ends.set(`${id}|${side}`, (ends.get(`${id}|${side}`) ?? 0) + 1);
      }
    });
    let changed = false;
    for (const [key, count] of ends) {
      if (count < 3) continue;
      const [id, side] = key.split('|') as [string, Side];
      const need = PER_ARROW * (count + 1);
      const now = size(id);
      const alongHeight = side === 'left' || side === 'right';
      if ((alongHeight ? now.height : now.width) < need) {
        grown.set(id, alongHeight ? { ...now, height: need } : { ...now, width: need });
        changed = true;
      }
    }
    const titles = frames.map((f, i) => {
      const placed = placeTitle(f, sizes.groupLabelWidths[i] ?? 0, routes, atBottom.has(i));
      if (!placed.clear) {
        if (!atBottom.has(i)) atBottom.add(i);
        else if ((widened.get(i) ?? 0) < 2) {
          // Neither edge has a clear stretch: the frame grows wider and the title goes back to the top.
          atBottom.delete(i);
          widened.set(i, (widened.get(i) ?? 0) + 1);
        } else return placed.rect;
        changed = true;
      }
      return placed.rect;
    });
    result = { nodes, frames, routes, reserved, titles };
    if (!changed) break;
  }

  const { nodes, frames, routes, reserved, titles } = result;
  let labels: (Rect | undefined)[];
  try {
    labels = placeLabels(
      routes,
      sizes.edgeLabelWidths.map((w) => (w === undefined ? undefined : edgeLabelWidth(w))),
      [...nodes, ...titles],
      frames,
      reserved,
    );
  } catch (error) {
    if (!(error instanceof NoRoomForLabel)) throw error;
    const edge = data.edges[error.index]!;
    const name = (id: string) => data.nodes.find((n) => n.id === id)?.label ?? id;
    throw new Error(
      `data.edges[${error.index}].label: no room for "${edge.label ?? ''}": shorten it, or drop a label between "${name(edge.from)}" and "${name(edge.to)}"`,
      { cause: error },
    );
  }

  // The whole diagram's box: everything drawn, so a route or label that leaves the box elkjs reports is not cut off.
  const boxes = [
    ...nodes,
    ...frames,
    ...routes.flatMap((r) => r.map((p) => ({ x: p.x, y: p.y, width: 0, height: 0 }))),
    ...labels.flatMap((l) => (l === undefined ? [] : [l])),
  ];
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width));
  const bottom = Math.max(...boxes.map((b) => b.y + b.height));
  const moved = (r: Rect): Rect => ({ ...r, x: r.x - left, y: r.y - top });
  return {
    width: right - left,
    height: bottom - top,
    nodes: nodes.map(moved),
    groups: frames.map(moved),
    titles: titles.map(moved),
    edges: routes.map((points, i) => ({
      points: points.map((p) => ({ x: p.x - left, y: p.y - top })),
      label: labels[i] === undefined ? undefined : moved(labels[i]!),
    })),
  };
}
