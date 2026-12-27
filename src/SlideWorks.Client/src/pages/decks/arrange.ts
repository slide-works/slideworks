// The one place that sorts the library's rows into folders, families and pins. A family is a parent deck and the
// decks inside it, drawn once, where its parent is. Order comes from the order rows arrive in (newest first).

export interface ArrangeRow {
  id: string;
  title: string;
  parentId: string | null;
  folderId: string | null;
  pinned: boolean;
  /** ISO, UTC. Only used to merge own and shared rows, compared as text. */
  updatedAt: string;
}

export interface Library<T extends ArrangeRow> {
  own: readonly T[];
  shared: readonly T[];
}

/** All decks, the decks in no folder, or a folder's id. */
export type Place = 'all' | 'none' | (string & {});

export type Entry<T extends ArrangeRow> =
  | {
      kind: 'family';
      deck: T;
      inside: T[];
      /** The decks inside a search lets through: the matching ones, or all of them when none match. */
      shown: T[];
      openedBySearch: boolean;
      /** The newest deck inside, when it is newer than the parent. */
      newerInside: T | null;
    }
  /** A pinned deck inside, drawn by itself among the pins. */
  | { kind: 'alone'; deck: T; parentTitle: string };

export interface Arrangement<T extends ArrangeRow> {
  pinned: Entry<T>[];
  rest: Entry<T>[];
  shared: Entry<T>[];
}

export interface DeckCounts {
  all: number;
  none: number;
  /** A folder with nothing in it has no key. */
  byFolder: Partial<Record<string, number>>;
}

interface Family<T> {
  deck: T;
  own: boolean;
  inside: T[];
}

/** Whether a search finds a deck: its title holds it, ignoring case and the spaces around it. */
export function titleMatches({ title }: { title: string }, search: string): boolean {
  return title.toLowerCase().includes(search.trim().toLowerCase());
}

export function arrange<T extends ArrangeRow>(
  { own, shared }: Library<T>,
  { place, search }: { place: Place; search: string },
): Arrangement<T> {
  const rows = merge(own, shared);
  const familyOf = familiesOf(rows, new Set(own));
  const families = new Set<Family<T>>();
  // Newest first, so a family is added where its newest deck is.
  for (const row of rows) families.add(familyOf.get(row.id)!);

  const needle = search.trim();
  const matches = (row: T) => titleMatches(row, search);
  const inPlace = (family: Family<T>) => {
    if (needle || place === 'all') return true;
    if (place === 'none') return family.own && family.deck.folderId === null;
    return family.deck.folderId === place;
  };

  const result: Arrangement<T> = { pinned: [], rest: [], shared: [] };
  for (const family of families) {
    if (!inPlace(family)) continue;
    const found = needle ? family.inside.filter(matches) : [];
    if (needle) {
      if (!found.length && !matches(family.deck)) continue;
    } else if (family.deck.pinned) continue;
    (family.own ? result.rest : result.shared).push(familyEntry(family, found));
  }

  if (needle) return result;
  for (const row of rows) {
    const family = familyOf.get(row.id)!;
    if (!row.pinned || !inPlace(family)) continue;
    result.pinned.push(
      family.deck === row
        ? familyEntry(family, [])
        : { kind: 'alone', deck: row, parentTitle: family.deck.title },
    );
  }
  return result;
}

/** What each folder button says. A deck inside counts where its parent is. */
export function countsOf<T extends ArrangeRow>(
  own: readonly T[],
  shared: readonly T[],
): DeckCounts {
  const owned = new Set(own);
  const rows = [...own, ...shared];
  const familyOf = familiesOf(rows, owned);
  const counts: DeckCounts = { all: own.length, none: 0, byFolder: {} };
  for (const row of rows) {
    const family = familyOf.get(row.id)!;
    const folderId = family.deck.folderId;
    if (folderId !== null) counts.byFolder[folderId] = (counts.byFolder[folderId] ?? 0) + 1;
    else if (owned.has(row) && family.own) counts.none += 1;
  }
  return counts;
}

/** Both lists newest first, each in its arrival order; own goes before shared when they changed at the same time. */
function merge<T extends ArrangeRow>(own: readonly T[], shared: readonly T[]): T[] {
  const rows: T[] = [];
  let next = 0;
  for (const row of own) {
    while (next < shared.length && shared[next].updatedAt > row.updatedAt)
      rows.push(shared[next++]);
    rows.push(row);
  }
  return rows.concat(shared.slice(next));
}

/**
 * Every row's family by the row's id. A row is top level when its parent isn't among the rows, or isn't top level
 * itself: own and shared rows are read separately, so a move between the reads can leave a chain.
 */
function familiesOf<T extends ArrangeRow>(rows: readonly T[], own: ReadonlySet<T>) {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const listedParent = (row: T) => (row.parentId === null ? undefined : byId.get(row.parentId));
  const parentOf = (row: T) => {
    const parent = listedParent(row);
    return parent && !listedParent(parent) ? parent : undefined;
  };
  const familyOf = new Map<string, Family<T>>();
  for (const row of rows) {
    if (!parentOf(row)) familyOf.set(row.id, { deck: row, own: own.has(row), inside: [] });
  }
  for (const row of rows) {
    const parent = parentOf(row);
    if (!parent) continue;
    const family = familyOf.get(parent.id)!;
    family.inside.push(row);
    familyOf.set(row.id, family);
  }
  return familyOf;
}

function familyEntry<T extends ArrangeRow>({ deck, inside }: Family<T>, found: T[]): Entry<T> {
  const newest = inside.at(0);
  return {
    kind: 'family',
    deck,
    inside,
    shown: found.length ? found : inside,
    openedBySearch: found.length > 0,
    newerInside: newest && newest.updatedAt > deck.updatedAt ? newest : null,
  };
}
