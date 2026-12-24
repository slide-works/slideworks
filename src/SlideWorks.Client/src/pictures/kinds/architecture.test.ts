// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createChecker } from '../check';
import { kind } from './architecture';
import { place, type Elk } from './architecture/layout';
import { roundedPath, headPath } from './architecture/route';
import { NoRoomForLabel, placeLabels } from './architecture/labels';
import { inWords } from './architecture/words';
import type { ArchitectureData } from './architecture/types';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

const valid: ArchitectureData = {
  nodes: [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B' },
  ],
  edges: [{ from: 'a', to: 'b' }],
};

function errorsOf(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}
const nodes = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `n${i}`, label: `N${i}` }));

describe('architecture kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const guide = fs.readFileSync(
      new URL('../../../../contracts/pictures/architecture.md', import.meta.url),
      'utf8',
    );
    const file = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]) as {
      kind: string;
      data: unknown;
    };
    expect(file.kind).toBe('architecture');
    expect(errorsOf(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    expect(errorsOf(valid)).toEqual({ result: valid, errors: [] });
  });

  it('check_WhenAKeyIsUnknown_ShouldReportItsPath', () => {
    expect(errorsOf({ ...valid, shape: 'x' }).errors).toEqual(['data.shape: unknown field']);
    expect(
      errorsOf({ ...valid, nodes: [{ id: 'a', label: 'A', size: 1 }, valid.nodes[1]] }).errors,
    ).toEqual(['data.nodes[0].size: unknown field']);
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOne', () => {
    const { errors } = errorsOf({
      direction: 'up',
      groups: [{ id: 'g'.repeat(21), label: 'l'.repeat(25) }],
      nodes: [
        {
          id: 'a'.repeat(21),
          label: 'l'.repeat(25),
          detail: 'd'.repeat(33),
          icon: 'zzzzzzzz',
          tone: 'loud',
        },
        { id: 'b', label: 'B' },
      ],
      edges: [{ from: 'b', to: 'b'.repeat(21), label: 'e'.repeat(21), dashed: 'yes' }],
    });
    expect(errors).toEqual([
      "data.direction: expected one of 'right', 'down' (got 'up')",
      'data.groups[0].id: at most 20 characters (got 21)',
      'data.groups[0].label: at most 24 characters (got 25)',
      'data.nodes[0].id: at most 20 characters (got 21)',
      'data.nodes[0].label: at most 24 characters (got 25)',
      'data.nodes[0].detail: at most 32 characters (got 33)',
      "data.nodes[0].icon: unknown icon 'zzzzzzzz'",
      "data.nodes[0].tone: expected one of 'normal', 'accent', 'quiet' (got 'loud')",
      'data.edges[0].to: at most 20 characters (got 21)',
      'data.edges[0].label: at most 20 characters (got 21)',
      'data.edges[0].dashed: expected true or false',
    ]);
  });

  it('check_WhenTheListsAreTooShortOrLong_ShouldSayHowMany', () => {
    expect(errorsOf({ ...valid, nodes: nodes(1) }).errors[0]).toMatch(/^data\.nodes: /);
    expect(errorsOf({ ...valid, nodes: nodes(13) }).errors[0]).toMatch(/^data\.nodes: /);
    expect(errorsOf({ ...valid, edges: [] }).errors[0]).toMatch(/^data\.edges: /);
    const many = Array.from({ length: 17 }, () => ({ from: 'a', to: 'b' }));
    expect(errorsOf({ ...valid, edges: many }).errors[0]).toMatch(/^data\.edges: /);
    expect(errorsOf({ ...valid, groups: [] }).errors[0]).toMatch(/^data\.groups: /);
    const groups = Array.from({ length: 5 }, (_, i) => ({ id: `g${i}`, label: `G${i}` }));
    expect(errorsOf({ ...valid, groups }).errors[0]).toMatch(/^data\.groups: /);
  });

  it('check_WhenAnEdgeNamesAnUnknownNode_ShouldReportItsPath', () => {
    const edges = [
      { from: 'a', to: 'b' },
      { from: 'b', to: 'a' },
      { from: 'x', to: 'b' },
      { from: 'a', to: 'y' },
    ];
    expect(errorsOf({ ...valid, edges }).errors).toEqual([
      'data.edges[2].from: no node called "x"',
      'data.edges[3].to: no node called "y"',
    ]);
  });

  it('check_WhenAnEdgeGoesToItsOwnBox_ShouldRefuseIt', () => {
    expect(errorsOf({ ...valid, edges: [{ from: 'a', to: 'a' }] }).errors).toEqual([
      'data.edges[0].to: an arrow cannot go from a box to itself',
    ]);
  });

  it('check_WhenIdsAreUsedTwice_ShouldRefuseTheSecond', () => {
    const data = {
      groups: [
        { id: 'g', label: 'G' },
        { id: 'g', label: 'G2' },
      ],
      nodes: [
        { id: 'a', label: 'A', group: 'g' },
        { id: 'a', label: 'A2', group: 'g' },
      ],
      edges: [{ from: 'a', to: 'a' }],
    };
    expect(errorsOf(data).errors).toEqual([
      'data.groups[1].id: duplicate id "g"',
      'data.nodes[1].id: duplicate id "a"',
      'data.edges[0].to: an arrow cannot go from a box to itself',
    ]);
  });

  it('check_WhenAGroupIsEmptyOrHoldsOneNode_ShouldRefuseIt', () => {
    const groups = [
      { id: 'empty', label: 'Empty' },
      { id: 'one', label: 'One' },
      { id: 'two', label: 'Two' },
    ];
    const data = {
      groups,
      nodes: [
        { id: 'a', label: 'A', group: 'one' },
        { id: 'b', label: 'B', group: 'two' },
        { id: 'c', label: 'C', group: 'two' },
        { id: 'd', label: 'D', group: 'gone' },
      ],
      edges: [{ from: 'a', to: 'b' }],
    };
    expect(errorsOf(data).errors).toEqual([
      'data.nodes[3].group: no group called "gone"',
      'data.groups[0]: no node is in group "empty"',
      'data.groups[1]: group "one" holds one node: a group needs at least 2',
    ]);
  });

  it('check_WhenAGroupAndANodeShareAnId_ShouldAcceptIt', () => {
    const data = {
      groups: [{ id: 'api', label: 'API' }],
      nodes: [
        { id: 'api', label: 'API gateway', group: 'api' },
        { id: 'db', label: 'Database', group: 'api' },
        { id: 'web', label: 'Web' },
      ],
      edges: [{ from: 'web', to: 'api' }],
    };
    expect(errorsOf(data).errors).toEqual([]);
  });

  it('check_WhenAnIdIsASpaceAQuoteOrAnObjectMemberName_ShouldAcceptIt', () => {
    const data = {
      nodes: [
        { id: 'my "box"', label: 'A' },
        { id: 'constructor', label: 'B' },
        { id: '__proto__', label: 'C' },
      ],
      edges: [
        { from: 'my "box"', to: 'constructor' },
        { from: 'constructor', to: '__proto__' },
      ],
    };
    expect(errorsOf(data).errors).toEqual([]);
    expect(errorsOf({ ...data, edges: [{ from: 'toString', to: 'constructor' }] }).errors).toEqual([
      'data.edges[0].from: no node called "toString"',
    ]);
  });

  it('check_WhenTheDataIsNotAnObject_ShouldSayExpectedAnObject', () => {
    expect(errorsOf([]).errors).toEqual(['data: expected an object']);
  });

  it('inWords_WhenThereAreGroupsAndLabels_ShouldNameEachArrowWithItsDirectionAndLabel', () => {
    const words = inWords({
      groups: [{ id: 'g', label: 'Services' }],
      nodes: [
        { id: 'a', label: 'Search', group: 'g' },
        { id: 'b', label: 'Booking', group: 'g' },
        { id: 'c', label: 'Redis' },
      ],
      edges: [
        { from: 'a', to: 'c', label: 'read first' },
        { from: 'c', to: 'b', dashed: true },
      ],
    });
    expect(words).toContain('Group Services holds Search, Booking.');
    expect(words).toContain('Search points to Redis: read first.');
    expect(words).toContain('Redis sometimes points to Booking.');
    expect(words).not.toContain('Booking points to Redis');
  });

  it('place_WhenTheLayoutDoesNotRouteAnEdge_ShouldSayWhich', async () => {
    const elk: Elk = {
      layout: (graph) =>
        Promise.resolve({
          ...graph,
          children: graph.children?.map((c, i) => ({ ...c, x: i * 300, y: 0 })),
          edges: [],
        }),
    };
    await expect(
      place(elk, valid, {
        nodeWidth: 200,
        nodeHeight: 80,
        groupLabelWidths: [],
        edgeLabelWidths: [undefined],
      }),
    ).rejects.toThrow('the layout drew no route for edge 0');
  });

  it('roundedPath_WhenTheRouteTurns_ShouldCutTheCornerShortOnBothSides', () => {
    const d = roundedPath([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
    ]);
    expect(d).toBe('M0 0L84 0Q100 0 100 16L100 50');
  });

  it('headPath_WhenTheRouteEndsGoingRight_ShouldPutTheTipOnTheEndPoint', () => {
    const d = headPath([
      { x: 0, y: 10 },
      { x: 100, y: 10 },
    ]);
    expect(d).toBe('M87 18L100 10L87 2');
  });

  it('placeLabels_WhenTheBestPlaceIsOnACard_ShouldChooseAClearOne', () => {
    const route = [
      { x: 0, y: 100 },
      { x: 400, y: 100 },
    ];
    // A card right below the middle of the line, where the label would go first.
    const card = { x: 150, y: 105, width: 100, height: 40 };
    const [label] = placeLabels([route], [100], [card]);
    expect(label).toBeDefined();
    const clear =
      label!.x + label!.width <= card.x ||
      label!.x >= card.x + card.width ||
      label!.y + label!.height <= card.y ||
      label!.y >= card.y + card.height;
    expect(clear).toBe(true);
  });

  it('placeLabels_WhenTwoLabelsWantTheSamePlace_ShouldKeepThemApart', () => {
    const route = [
      { x: 0, y: 100 },
      { x: 400, y: 100 },
    ];
    const other = [
      { x: 0, y: 260 },
      { x: 400, y: 260 },
    ];
    const [a, b] = placeLabels([route, other], [100, 100], []);
    const apart =
      a!.x + a!.width <= b!.x ||
      b!.x + b!.width <= a!.x ||
      a!.y + a!.height <= b!.y ||
      b!.y + b!.height <= a!.y;
    expect(apart).toBe(true);
  });

  it('placeLabels_WhenAnArrowHasNoLabel_ShouldLeaveItOut', () => {
    const route = [
      { x: 0, y: 100 },
      { x: 400, y: 100 },
    ];
    expect(placeLabels([route], [undefined], [])).toEqual([undefined]);
  });

  it('placeLabels_WhenNoPlaceIsFree_ShouldSayWhichArrow', () => {
    const route = [
      { x: 0, y: 100 },
      { x: 90, y: 100 },
    ];
    expect(() => placeLabels([route], [100], [])).toThrow(NoRoomForLabel);
    try {
      placeLabels([route], [100], []);
    } catch (error) {
      expect((error as NoRoomForLabel).index).toBe(0);
    }
  });
});
