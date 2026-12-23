import type { ElkExtendedEdge, ElkNode } from 'elkjs/lib/elk-api';
import type { ArchitectureData, Point, Rect } from './types';
import { placeLabels } from './labels';
import { widthOf } from './measure';

// The sizes of the cards, in slide pixels, before the diagram is scaled to its slot.
export const CARD = {
  padX: 18,
  tile: 48,
  gap: 12,
  heightPlain: 80,
  heightDetail: 104,
  slack: 6,
} as const;
const GROUP_PAD = { top: 56, side: 20, bottom: 20 };
const LABEL_PAD_X = 12;
const LABEL_HEIGHT = 34;
// Where a group's title is drawn inside its frame, and how tall it is: a label keeps clear of it.
export const GROUP_TITLE = { x: 24, y: 14, height: 30 } as const;

export type Placed = {
  width: number;
  height: number;
  nodes: Rect[];
  groups: Rect[];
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
export function measureSizes(data: ArchitectureData, family: string): Sizes {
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

// Places the cards, group frames, arrows and arrow labels with elkjs (the layered algorithm, the groups nested). The ids
// are given to elkjs with a prefix, so an id such as "constructor", or a group and a node with one id, cannot clash.
export async function place(elk: Elk, data: ArchitectureData, sizes: Sizes): Promise<Placed> {
  const groups = data.groups ?? [];
  const card = (id: string): ElkNode => ({
    id: nodeId(id),
    width: sizes.nodeWidth,
    height: sizes.nodeHeight,
  });
  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': data.direction === 'down' ? 'DOWN' : 'RIGHT',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.layered.spacing.nodeNodeBetweenLayers': '36',
      'elk.spacing.nodeNode': '34',
      'elk.spacing.edgeNode': '26',
      'elk.spacing.edgeEdge': '22',
      'elk.layered.spacing.edgeNodeBetweenLayers': '26',
      'elk.layered.spacing.edgeEdgeBetweenLayers': '18',
      'elk.spacing.edgeLabel': '6',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.padding': '[top=10,left=10,bottom=10,right=10]',
    },
    children: [
      ...groups.map((g, i): ElkNode => ({
        id: groupId(g.id),
        layoutOptions: {
          'elk.padding': `[top=${GROUP_PAD.top},left=${GROUP_PAD.side},bottom=${GROUP_PAD.bottom},right=${GROUP_PAD.side}]`,
          'elk.nodeSize.constraints': 'MINIMUM_SIZE',
          'elk.nodeSize.minimum': `(${Math.ceil((sizes.groupLabelWidths[i] ?? 0) + GROUP_PAD.side * 2)}, 0)`,
        },
        children: data.nodes.filter((n) => n.group === g.id).map((n) => card(n.id)),
      })),
      ...data.nodes.filter((n) => n.group === undefined).map((n) => card(n.id)),
    ],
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
  };

  const done = await elk.layout(graph);

  // Positions in elkjs are relative to the parent: add them up.
  const origin = new Map<string, Point>([['root', { x: 0, y: 0 }]]);
  const rects = new Map<string, Rect>();
  const walk = (parent: ElkNode, at: Point) => {
    for (const child of parent.children ?? []) {
      const x = at.x + (child.x ?? 0);
      const y = at.y + (child.y ?? 0);
      origin.set(child.id, { x, y });
      rects.set(child.id, { x, y, width: child.width ?? 0, height: child.height ?? 0 });
      walk(child, { x, y });
    }
  };
  walk(done, { x: 0, y: 0 });

  const rectOf = (id: string): Rect => {
    const rect = rects.get(id);
    if (rect === undefined) throw new Error(`the layout placed nothing for ${id}`);
    return rect;
  };
  const edges = data.edges.map((_, i) => {
    const edge = (done.edges ?? []).find((e) => e.id === `e${i}`) as ElkExtendedEdge | undefined;
    const section = edge?.sections?.[0];
    if (edge === undefined || section === undefined)
      throw new Error(`the layout drew no route for edge ${i}`);
    const at = origin.get(edge.container ?? 'root') ?? { x: 0, y: 0 };
    const shift = (p: Point): Point => ({ x: p.x + at.x, y: p.y + at.y });
    const points = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint].map(shift);
    return { points };
  });

  const nodes = data.nodes.map((n) => rectOf(nodeId(n.id)));
  const frames = groups.map((g) => rectOf(groupId(g.id)));
  const labels = placeLabels(
    edges.map((e) => e.points),
    sizes.edgeLabelWidths.map((w) => (w === undefined ? undefined : edgeLabelWidth(w))),
    [
      ...nodes,
      ...frames.map((f, i) => ({
        x: f.x + GROUP_TITLE.x,
        y: f.y + GROUP_TITLE.y,
        width: sizes.groupLabelWidths[i] ?? 0,
        height: GROUP_TITLE.height,
      })),
    ],
  );

  // The whole diagram's box: everything drawn, so a route or label that leaves the box elkjs reports is not cut off.
  const boxes = [
    ...nodes,
    ...frames,
    ...edges.flatMap((e) => e.points.map((p) => ({ x: p.x, y: p.y, width: 0, height: 0 }))),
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
    edges: edges.map((e, i) => ({
      points: e.points.map((p) => ({ x: p.x - left, y: p.y - top })),
      label: labels[i] === undefined ? undefined : moved(labels[i]!),
    })),
  };
}
