import type { Checker, Rule } from '../check';
import type { DrawProps, PictureKind } from '../types';
import { afterRead } from './afterRead';
import { StubPicture } from './StubPicture';

export type ScatterData = {
  x: string;
  y: string;
  groups: { name: string; highlight?: boolean; dots: [number, number][] }[];
  // `dot` is the dot's place in its group's list, counted from 1.
  names?: { group: string; dot: number; label: string }[];
  // Left out means true.
  trend?: boolean;
};

type Group = ScatterData['groups'][number];
type Name = NonNullable<ScatterData['names']>[number];

const LEAST_DOTS = 3;
const MOST_DOTS = 300;
const LIMIT = 1e12;

function checkGroups(groups: readonly { group: Group; path: string }[], c: Checker) {
  const seen = new Set<string>();
  for (const { group, path } of groups) {
    if (seen.has(group.name)) c.fail(`${path}.name`, 'used by another group');
    seen.add(group.name);
  }
  if (groups.filter(({ group }) => group.highlight === true).length > 1)
    c.fail('data.groups', 'at most one group can be highlighted');
}

// The rules that need every group.
function checkDots(groups: readonly Group[], trend: boolean, c: Checker) {
  const dots = groups.flatMap((group) => group.dots);
  if (dots.length < LEAST_DOTS)
    c.fail('data.groups', `at least ${LEAST_DOTS} dots in all (got ${dots.length})`);
  else if (dots.length > MOST_DOTS)
    c.fail(
      'data.groups',
      `at most ${MOST_DOTS} dots in all (got ${dots.length}). Narrow the question, or use box-plot or heatmap. Don't send a sample of the dots`,
    );
  else if (trend && dots.every(([x]) => x === dots[0]![0]))
    c.fail(
      'data.trend',
      'every dot has the same x, so there is no trend to draw. Set trend to false',
    );
}

function checkNames(names: readonly Name[], groups: readonly Group[], c: Checker) {
  const named = new Set<string>();
  names.forEach(({ group, dot }, i) => {
    const found = groups.find((g) => g.name === group);
    if (found === undefined) {
      c.fail(`data.names[${i}].group`, `no group called '${group}'`);
      return;
    }
    const count = found.dots.length;
    if (dot > count) {
      c.fail(`data.names[${i}].dot`, `'${group}' has ${count} ${count === 1 ? 'dot' : 'dots'}`);
      return;
    }
    const key = JSON.stringify([group, dot]);
    if (named.has(key)) c.fail(`data.names[${i}]`, 'this dot already has a name');
    named.add(key);
  });
}

// TODO: the drawing of the scatter replaces this stub.
function Draw(props: DrawProps<ScatterData>) {
  return <StubPicture {...props} name="scatter" />;
}

export const kind: PictureKind<ScatterData> = {
  name: 'scatter',
  check(data, c) {
    const found: { group: Group; path: string }[] = [];
    let groups: Group[] | undefined;
    let names: Name[] | undefined;
    let trend: boolean | undefined;

    const number = c.number(-LIMIT, LIMIT);
    const dot = c.list(2, 2, number) as Rule<[number, number]>;
    const group = c.object({
      name: c.text(20),
      highlight: c.optional(c.bool),
      // No limit of its own: the 300 is for all groups together, and has its own words.
      dots: c.list(1, Number.MAX_SAFE_INTEGER, dot),
    });
    const name = c.object({
      group: c.text(20),
      dot: c.whole(1, Number.MAX_SAFE_INTEGER),
      label: c.text(24),
    });
    const rule = c.object({
      x: c.text(40),
      y: c.text(40),
      groups: afterRead(
        c.list(
          1,
          3,
          afterRead(group, (read, path) => found.push({ group: read, path })),
        ),
        (read) => (groups = read),
      ),
      names: c.optional(afterRead(c.list(1, 5, name), (read) => (names = read))),
      trend: c.optional(afterRead(c.bool, (read) => (trend = read))),
    });
    const read = c.run(rule, data);

    checkGroups(found, c);
    // An empty list has already been refused as one.
    if (groups !== undefined && groups.length > 0) {
      checkDots(groups, trend ?? true, c);
      if (names !== undefined) checkNames(names, groups, c);
    }
    return read !== undefined && c.ok() ? read : undefined;
  },
  Draw,
};
