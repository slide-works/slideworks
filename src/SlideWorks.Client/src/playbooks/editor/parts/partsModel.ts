import type {
  PlaybookEditorView,
  PlaybookPartMissing,
  PlaybookPartView,
  PlaybookPartWrite,
  PlaybookVisibility,
} from '../../types';

export const PARTS_LIMIT = 20;
export const JOINED_LIMIT = 50_000;

// A part of the draft: a page (kept with what the list shows of it) or the playbook's own text, whose text is the form's.
export type PagePart = {
  kind: 'page';
  // Unique within the draft and stable while it is edited; the page id is not, since a page may appear twice.
  key: string;
  pageId: string;
  shortName: string;
  // Null for a page that isn't shared with the reader.
  name: string | null;
  // The owner's display name; null when the person owns the page.
  owner: string | null;
  visibility: PlaybookVisibility | null;
  revision: number | null;
  length: number | null;
  missing: PlaybookPartMissing | null;
  // How many files the page holds; null for a missing page.
  files: number | null;
  // The server's wording; null when there are no files, and on a part added but not saved yet.
  filesChanged: string | null;
  purpose: string | null;
};
export type DraftPart = PagePart | { kind: 'prompt'; key: string };

let counter = 0;
export const newPartKey = () => `part-${++counter}`;

// The draft's parts for a view; a playbook with no part rows (a new one) is its own text alone.
export function draftPartsOf(view: PlaybookEditorView): DraftPart[] {
  if (view.parts.length === 0) return [{ kind: 'prompt', key: newPartKey() }];
  return view.parts.map((part) => fromView(part));
}

function fromView(part: PlaybookPartView): DraftPart {
  if (part.kind === 'prompt' || part.pageId === null) return { kind: 'prompt', key: newPartKey() };
  return {
    kind: 'page',
    key: newPartKey(),
    pageId: part.pageId,
    shortName: part.shortName ?? '',
    name: part.name,
    owner: part.owner,
    visibility: part.visibility,
    revision: part.revision,
    length: part.length,
    missing: part.missing,
    files: part.files,
    filesChanged: part.filesChanged,
    purpose: part.purpose,
  };
}

// The saved playbook's parts that are the person's own pages: the ones a Public share makes public.
export const ownPageIdsOf = (view: PlaybookEditorView) =>
  view.parts.flatMap((part) =>
    part.pageId !== null && part.owner === null && part.missing === null ? [part.pageId] : [],
  );

// The parts with these pages shown as public. Nothing else of a part changes, so an unsaved draft is kept.
export const asPublic = (parts: DraftPart[], pageIds: ReadonlySet<string>): DraftPart[] =>
  parts.map((part) =>
    part.kind === 'page' && pageIds.has(part.pageId) ? { ...part, visibility: 'public' } : part,
  );

export const partKey = (part: DraftPart) => part.key;

export const hasOwnText = (parts: DraftPart[]) => parts.some((part) => part.kind === 'prompt');

export const pageIdsOf = (parts: DraftPart[]) =>
  parts.flatMap((part) => (part.kind === 'page' ? [part.pageId] : []));

// What a save sends, in order.
export const writeParts = (parts: DraftPart[]): PlaybookPartWrite[] =>
  parts.map((part) =>
    part.kind === 'page' ? { kind: 'page', pageId: part.pageId } : { kind: 'prompt' },
  );

// The characters the agent would read: each page's length plus the own text's. A missing page adds none.
export function joinedLength(parts: DraftPart[], ownText: string): number {
  return parts.reduce(
    (sum, part) => sum + (part.kind === 'prompt' ? ownText.length : (part.length ?? 0)),
    0,
  );
}

// The files the pages bring, a page used twice counting twice. A missing page adds none.
export const fileCount = (parts: DraftPart[]) =>
  parts.reduce((sum, part) => sum + (part.kind === 'page' ? (part.files ?? 0) : 0), 0);

// A signature of the parts and own text, for telling whether the draft differs from the saved playbook.
export const partsSignature = (parts: DraftPart[], ownText: string) =>
  JSON.stringify([writeParts(parts), hasOwnText(parts) ? ownText : '']);

// Where a picked page goes: at the end (Add), or in place of the part at `replace` (Find another page…). A page may be in
// the list more than once (C3).
export function placePage(
  parts: DraftPart[],
  target: 'add' | { replace: number },
  page: PagePart,
): DraftPart[] {
  if (target === 'add') return [...parts, page];
  return parts.map((part, index) => (index === target.replace ? page : part));
}

// Moves the part at `index` one place up (-1) or down (1); at an end it stays.
export function movePart(parts: DraftPart[], index: number, by: -1 | 1): DraftPart[] {
  const to = index + by;
  if (to < 0 || to >= parts.length) return parts;
  const next = [...parts];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}
