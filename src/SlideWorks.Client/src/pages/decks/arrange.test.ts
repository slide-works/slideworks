import { describe, expect, it } from 'vitest';
import { arrange, countsOf, type ArrangeRow, type Entry, type Place } from './arrange';

// Rows are written newest first, as the server sends them; `day` is when the deck last changed.
function deck(id: string, day: number, more: Partial<ArrangeRow> = {}): ArrangeRow {
  return {
    id,
    title: id,
    parentId: null,
    folderId: null,
    pinned: false,
    updatedAt: `2026-03-${String(day).padStart(2, '0')}T09:00:00+00:00`,
    ...more,
  };
}

function draw(
  own: ArrangeRow[],
  shared: ArrangeRow[] = [],
  { place = 'all', search = '' }: { place?: Place; search?: string } = {},
) {
  return arrange({ own, shared }, { place, search });
}

// 'talk[b,a]' is a family, 'a<talk' a deck drawn alone.
function names(entries: Entry<ArrangeRow>[]) {
  return entries.map((entry) => {
    if (entry.kind === 'alone') return `${entry.deck.id}<${entry.parentTitle}`;
    const inside = entry.shown.map((row) => row.id).join(',');
    return inside ? `${entry.deck.id}[${inside}]` : entry.deck.id;
  });
}

function drawn(result: ReturnType<typeof draw>) {
  return { pinned: names(result.pinned), rest: names(result.rest), shared: names(result.shared) };
}

function familyOf(entry: Entry<ArrangeRow>) {
  if (entry.kind !== 'family') throw new Error(`${entry.deck.id} is not drawn as a family`);
  return entry;
}

describe('arrange', () => {
  it('puts a family where its newest deck is, and says which deck inside is newer', () => {
    const result = draw([
      deck('newer', 9, { parentId: 'talk' }),
      deck('solo', 8),
      deck('talk', 5),
      deck('older', 2, { parentId: 'talk' }),
    ]);

    expect(names(result.rest)).toEqual(['talk[newer,older]', 'solo']);
    expect(familyOf(result.rest[0]).newerInside?.id).toBe('newer');
    expect(familyOf(result.rest[1]).newerInside).toBeNull();
  });

  it('says nothing is newer when the parent changed last or at the same time', () => {
    const result = draw([deck('talk', 5), deck('same', 5, { parentId: 'talk' })]);

    expect(familyOf(result.rest[0]).newerInside).toBeNull();
  });

  it('moves a family above a later deck for a newer deck from the other list', () => {
    const inRest = draw(
      [deck('solo', 5), deck('talk', 2)],
      [deck('theirs', 9, { parentId: 'talk' })],
    );
    const inShared = draw(
      [deck('mine', 9, { parentId: 'talk' })],
      [deck('solo', 5), deck('talk', 2)],
    );

    expect(names(inRest.rest)).toEqual(['talk[theirs]', 'solo']);
    expect(names(inShared.shared)).toEqual(['talk[mine]', 'solo']);
  });

  it('orders pins by their own change time, not by a newer deck inside', () => {
    const result = draw([
      deck('inside', 9, { parentId: 'talk' }),
      deck('solo', 7, { pinned: true }),
      deck('talk', 5, { pinned: true }),
    ]);

    expect(names(result.pinned)).toEqual(['solo', 'talk[inside]']);
  });

  it('shows only the matching deck inside when the parent matches too', () => {
    const result = draw(
      [
        deck('talk', 5, { title: 'Plan' }),
        deck('a', 4, { parentId: 'talk', title: 'Plan part one' }),
        deck('b', 3, { parentId: 'talk' }),
      ],
      [],
      { search: 'plan' },
    );

    expect(names(result.rest)).toEqual(['talk[a]']);
    expect(familyOf(result.rest[0]).openedBySearch).toBe(true);
  });

  it('treats a row whose parent is itself inside a deck as top level', () => {
    const own = [deck('x', 9, { parentId: 'p' }), deck('q', 7, { folderId: 'fld_a' })];
    const shared = [deck('p', 8, { parentId: 'q' })];

    expect(drawn(draw(own, shared))).toEqual({ pinned: [], rest: ['x', 'q[p]'], shared: [] });
    expect(countsOf(own, shared)).toEqual({ all: 2, none: 1, byFolder: { fld_a: 2 } });
  });

  it('keeps the same row objects', () => {
    const talk = deck('talk', 5);
    const inside = deck('a', 4, { parentId: 'talk' });

    const family = familyOf(draw([talk, inside]).rest[0]);

    expect(family.deck).toBe(talk);
    expect(family.inside[0]).toBe(inside);
    expect(family.openedBySearch).toBe(false);
  });

  it('shows an open folder its own families and only its own pins', () => {
    const own = [
      deck('in', 9, { folderId: 'fld_a' }),
      deck('pinned-in', 8, { folderId: 'fld_a', pinned: true }),
      deck('pinned-out', 7, { folderId: 'fld_b', pinned: true }),
      deck('out', 6),
      deck('talk', 5, { folderId: 'fld_a' }),
      deck('inside', 4, { parentId: 'talk' }),
    ];
    const shared = [deck('theirs', 3, { folderId: 'fld_a' }), deck('theirs-out', 2)];

    expect(drawn(draw(own, shared, { place: 'fld_a' }))).toEqual({
      pinned: ['pinned-in'],
      rest: ['in', 'talk[inside]'],
      shared: ['theirs'],
    });
  });

  it('brings a pinned parent with its decks and leaves the rest of the list', () => {
    const result = draw([
      deck('solo', 9),
      deck('talk', 5, { pinned: true }),
      deck('a', 4, { parentId: 'talk' }),
    ]);

    expect(drawn(result)).toEqual({ pinned: ['talk[a]'], rest: ['solo'], shared: [] });
  });

  it('shows a pinned deck inside alone with its parent title, and keeps it in its family', () => {
    const result = draw([
      deck('talk', 5, { title: 'Spring talk' }),
      deck('a', 4, { parentId: 'talk', pinned: true }),
    ]);

    expect(drawn(result)).toEqual({ pinned: ['a<Spring talk'], rest: ['talk[a]'], shared: [] });
  });

  it('pins both a parent and a deck inside', () => {
    const result = draw([
      deck('a', 9, { parentId: 'talk', pinned: true }),
      deck('talk', 5, { pinned: true }),
    ]);

    expect(drawn(result)).toEqual({ pinned: ['a<talk', 'talk[a]'], rest: [], shared: [] });
  });

  it('leaves a pinned deck inside out of a folder other than its family’s', () => {
    const own = [
      deck('talk', 5, { folderId: 'fld_a' }),
      deck('a', 4, { parentId: 'talk', pinned: true }),
    ];

    expect(drawn(draw(own, [], { place: 'fld_b' }))).toEqual({ pinned: [], rest: [], shared: [] });
    expect(names(draw(own, [], { place: 'fld_a' }).pinned)).toEqual(['a<talk']);
  });

  it('looks in every folder when searching, and opens a family whose inside deck matches', () => {
    const own = [
      deck('talk', 5, { folderId: 'fld_a', pinned: true }),
      deck('budget', 4, { parentId: 'talk', pinned: true }),
      deck('notes', 3, { parentId: 'talk' }),
      deck('solo', 2),
    ];

    const result = draw(own, [], { place: 'fld_b', search: 'BUDGET' });

    expect(drawn(result)).toEqual({ pinned: [], rest: ['talk[budget]'], shared: [] });
    const family = familyOf(result.rest[0]);
    expect(family.openedBySearch).toBe(true);
    expect(family.inside.map((row) => row.id)).toEqual(['budget', 'notes']);
  });

  it('leaves the family as it was, with every deck, when only the parent matches', () => {
    const result = draw(
      [deck('talk', 5), deck('a', 4, { parentId: 'talk' }), deck('b', 3, { parentId: 'talk' })],
      [],
      { search: 'talk' },
    );

    expect(names(result.rest)).toEqual(['talk[a,b]']);
    expect(familyOf(result.rest[0]).openedBySearch).toBe(false);
  });

  it('finds matches in both groups', () => {
    const result = draw(
      [deck('plan one', 5), deck('other', 4)],
      [deck('theirs', 3), deck('plan two', 2, { parentId: 'theirs' }), deck('else', 1)],
      { place: 'none', search: 'plan' },
    );

    expect(drawn(result)).toEqual({ pinned: [], rest: ['plan one'], shared: ['theirs[plan two]'] });
  });

  it('trims the search and reads special characters as themselves', () => {
    const own = [deck('a', 5, { title: 'Costs (draft) [v2].*' }), deck('b', 4, { title: 'Costs' })];

    expect(names(draw(own, [], { search: '  (DRAFT) [v2].*  ' }).rest)).toEqual(['a']);
    expect(names(draw(own, [], { search: '.' }).rest)).toEqual(['a']);
    expect(names(draw(own, [], { search: '   ' }).rest)).toEqual(['a', 'b']);
  });

  it('draws my deck inside someone else’s parent under it in shared', () => {
    const own = [deck('mine', 9, { parentId: 'theirs' }), deck('solo', 8)];

    const result = draw(own, [deck('theirs', 2)]);

    expect(drawn(result)).toEqual({ pinned: [], rest: ['solo'], shared: ['theirs[mine]'] });
    expect(countsOf(own, [deck('theirs', 2)]).all).toBe(2);
  });

  it('draws someone else’s deck inside my parent under it in rest', () => {
    const result = draw([deck('talk', 2)], [deck('theirs', 9, { parentId: 'talk' })]);

    expect(drawn(result)).toEqual({ pinned: [], rest: ['talk[theirs]'], shared: [] });
    expect(familyOf(result.rest[0]).newerInside?.id).toBe('theirs');
  });

  it('sorts a mixed family newest first by when each deck changed', () => {
    const result = draw(
      [
        deck('mine-8', 8, { parentId: 'talk' }),
        deck('mine-4', 4, { parentId: 'talk' }),
        deck('talk', 1),
      ],
      [deck('theirs-9', 9, { parentId: 'talk' }), deck('theirs-4', 4, { parentId: 'talk' })],
    );

    expect(names(result.rest)).toEqual(['talk[theirs-9,mine-8,mine-4,theirs-4]']);
  });

  it('compares times with and without fractions of a second', () => {
    const at = (time: string) => ({ updatedAt: `2026-03-01T09:00:${time}+00:00` });
    const result = draw(
      [deck('a', 1, { ...at('00.12'), pinned: true }), deck('c', 1, { ...at('00'), pinned: true })],
      [deck('b', 1, { ...at('00.1'), pinned: true })],
    );

    expect(names(result.pinned)).toEqual(['a', 'b', 'c']);
  });

  it('keeps arrival order within one list', () => {
    const result = draw([deck('z', 5), deck('a', 5)], [deck('y', 5), deck('b', 5)]);

    expect(drawn(result)).toEqual({ pinned: [], rest: ['z', 'a'], shared: ['y', 'b'] });
  });

  it('pins own and shared decks together, newest first', () => {
    const result = draw(
      [deck('mine', 5, { pinned: true })],
      [deck('theirs', 7, { pinned: true }), deck('unpinned', 6)],
    );

    expect(drawn(result)).toEqual({ pinned: ['theirs', 'mine'], rest: [], shared: ['unpinned'] });
  });

  it('brings a pinned shared parent with its decks', () => {
    const result = draw(
      [deck('mine', 4, { parentId: 'theirs' })],
      [deck('theirs', 7, { pinned: true })],
    );

    expect(drawn(result)).toEqual({ pinned: ['theirs[mine]'], rest: [], shared: [] });
  });

  it('shows no shared decks in no folder, and only pins whose family is mine', () => {
    const own = [
      deck('loose', 9, { pinned: true }),
      deck('filed', 8, { folderId: 'fld_a', pinned: true }),
      deck('in-theirs', 7, { parentId: 'theirs', pinned: true }),
      deck('talk', 6),
    ];
    const shared = [deck('theirs', 5), deck('in-mine', 4, { parentId: 'talk', pinned: true })];

    expect(drawn(draw(own, shared, { place: 'none' }))).toEqual({
      pinned: ['loose', 'in-mine<talk'],
      rest: ['talk[in-mine]'],
      shared: [],
    });
  });

  it('treats a row whose parent isn’t in either list as top level', () => {
    const result = draw([deck('orphan', 5, { parentId: 'gone', pinned: true }), deck('b', 4)]);

    expect(drawn(result)).toEqual({ pinned: ['orphan'], rest: ['b'], shared: [] });
  });

  it('treats a row with a hidden parent as top level', () => {
    const hidden = { ...deck('mine', 5, { folderId: 'fld_a' }), hiddenParentId: 'theirs' };

    expect(names(draw([hidden], [], { place: 'fld_a' }).rest)).toEqual(['mine']);
  });

  it('draws nothing for an empty library or an empty folder', () => {
    const nothing = { pinned: [], rest: [], shared: [] };

    expect(drawn(draw([]))).toEqual(nothing);
    expect(drawn(draw([deck('a', 5, { pinned: true })], [], { place: 'fld_empty' }))).toEqual(
      nothing,
    );
  });
});

describe('countsOf', () => {
  it('follows the parent’s folder and adds shared decks to a folder, but not to all decks', () => {
    const own = [
      deck('talk', 9, { folderId: 'fld_a' }),
      deck('a', 8, { parentId: 'talk' }),
      deck('mine-in-theirs', 7, { parentId: 'theirs' }),
      deck('loose', 6),
    ];
    const shared = [
      deck('theirs', 5, { folderId: 'fld_b' }),
      deck('their-loose', 4),
      deck('theirs-in-mine', 3, { parentId: 'talk' }),
    ];

    expect(countsOf(own, shared)).toEqual({ all: 4, none: 1, byFolder: { fld_a: 3, fld_b: 2 } });
  });

  it('neither counts nor draws my deck inside an unfiled shared parent in no folder', () => {
    const own = [deck('mine', 5, { parentId: 'theirs' })];
    const shared = [deck('theirs', 4)];

    expect(countsOf(own, shared)).toEqual({ all: 1, none: 0, byFolder: {} });
    expect(drawn(draw(own, shared, { place: 'none' }))).toEqual({
      pinned: [],
      rest: [],
      shared: [],
    });
  });

  it('counts an empty library as nothing', () => {
    expect(countsOf([], [])).toEqual({ all: 0, none: 0, byFolder: {} });
  });
});
