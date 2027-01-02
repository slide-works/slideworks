import type { Page, Route } from 'playwright/test';
import type { DeckFileChange, DeckFileDetail, DeckFilesView } from '../deckFiles/types';

// The sentences of the server's refusals (DeckFileRefusals).
const REFUSALS = {
  not_editor: [403, 'You can view this deck, but not change its files.'],
  file_name_invalid: [400, "That file name can't be used."],
  file_empty: [400, 'That file is empty.'],
  note_too_long: [400, 'A note can be 300 characters long.'],
  slide_unknown: [400, 'That slide is no longer in the deck.'],
  file_not_found: [404, 'That file is no longer in this deck.'],
  version_not_found: [404, "That version isn't there."],
  file_name_taken: [409, 'This deck already has {name}.'],
  files_full: [409, 'This deck has 20 files, which is the most it can hold. Remove one first.'],
  file_too_large: [413, 'That file is over 50 MB. Link to it from a slide instead.'],
  not_live: [409, 'Start the live session first. Nobody has joined yet.'],
  not_for_audience: [409, 'That file is for presenters only.'],
} as const;

export type DeckFileRefusal = keyof typeof REFUSALS;

export type DeckFilesStub = {
  // The files the deck starts with.
  files: DeckFilesView;
  // The deck's slides, so a link knows a slide's number.
  slides?: { id: string; number: number }[];
  // Answered to the next calls that write, in order, in place of doing them; 'network-down' gets no answer, and
  // `held` does the write once it resolves. A taken name is not one of them: its answer names the file that has it, so
  // give the stub that file.
  answers?: (
    Exclude<DeckFileRefusal, 'file_name_taken'> | 'network-down' | { held: Promise<void> } | 'ok'
  )[];
  // Whether a live session is open, for Hand out. It is unless this says false.
  live?: boolean;
};

export type DeckFilesStubState = {
  // The live files as they are now; the deck page reads these.
  view: () => DeckFilesView;
  // Each write asked for, as "METHOD path-after-files".
  writes: string[];
  // The ids of the files handed out.
  handedOut: Set<string>;
};

type Kept = { detail: DeckFileDetail; removed: boolean };

// Answers the deck file routes at the network boundary, keeping what was done: add, replace, change, link, unlink,
// use a version, hand out, remove and restore, with the refusals a stateful server gives.
export async function stubDeckFilesApi(
  page: Page,
  stub: DeckFilesStub,
): Promise<DeckFilesStubState> {
  const slides = stub.slides ?? [];
  const answers = [...(stub.answers ?? [])];
  const kept: Kept[] = stub.files.items.map((file) => ({
    detail: {
      file: structuredClone(file),
      versions: Array.from({ length: file.version }, (_, i) =>
        versionOf(file.version - i, file.size, i === 0),
      ),
    },
    removed: false,
  }));
  let added = 0;
  const state: DeckFilesStubState = {
    writes: [],
    handedOut: new Set(),
    view: () => ({
      ...stub.files,
      items: kept.filter((k) => !k.removed).map((k) => k.detail.file),
    }),
  };

  await page.route(/\/api\/decks\/[^/]+\/files(\/|\?|$)/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const path = url.pathname.split('/files')[1];
    const [, id, part, arg, verb] = path.split('/');
    const found = kept.find((k) => k.detail.file.id === id);

    if (method === 'GET') {
      if (!found || found.removed) return refuse(route, 'file_not_found');
      if (part === 'versions') return route.fulfill({ body: 'sample file' });
      return route.fulfill({ json: found.detail });
    }

    state.writes.push(`${method} ${path}`);
    const answer = answers.shift() ?? 'ok';
    if (answer === 'network-down') return route.abort('connectionrefused');
    if (typeof answer === 'object') await answer.held;
    else if (answer !== 'ok') return refuse(route, answer);

    const live = () => kept.filter((k) => !k.removed);
    const taken = (name: string, except?: Kept) =>
      live().find((k) => k !== except && k.detail.file.name.toLowerCase() === name.toLowerCase());
    const full = () => live().length >= stub.files.max;
    const size = () => `${request.postDataBuffer()?.length ?? 0} B`;

    if (id === undefined) {
      let name = url.searchParams.get('name') ?? '';
      if (name === '') return refuse(route, 'file_name_invalid');
      if (size() === '0 B') return refuse(route, 'file_empty');
      const same = taken(name);
      if (same && url.searchParams.get('keepBoth') !== 'true') {
        return refuse(route, 'file_name_taken', same.detail.file.name, same.detail.file.id);
      }
      if (full()) return refuse(route, 'files_full');
      name = freeName(name, (candidate) => taken(candidate) !== undefined);
      const slideId = url.searchParams.get('slide');
      const slide = slides.find((s) => s.id === slideId);
      if (slideId !== null && !slide) return refuse(route, 'slide_unknown');
      added += 1;
      const extension = /\.([a-z0-9]{1,5})$/i.exec(name)?.[1];
      const detail: DeckFileDetail = {
        file: {
          id: `df_Added${added}`,
          name,
          kind: extension?.toUpperCase() ?? 'FILE',
          size: size(),
          audience: false,
          note: null,
          slides: slide ? [{ ...slide }] : [],
          version: 1,
        },
        versions: [versionOf(1, size(), true)],
      };
      kept.push({ detail, removed: false });
      return route.fulfill({ status: 201, json: detail.file });
    }

    if (!found) return refuse(route, 'file_not_found');
    const { file } = found.detail;
    if (part === 'restore') {
      if (found.removed && full()) return refuse(route, 'files_full');
      file.name = freeName(file.name, (candidate) => taken(candidate, found) !== undefined);
      found.removed = false;
      return route.fulfill({ json: file });
    }
    if (found.removed) return refuse(route, 'file_not_found');
    if (part === 'hand-out') {
      if (!file.audience) return refuse(route, 'not_for_audience');
      // A file that goes with no slide is the audience's already.
      if (file.slides.length > 0) {
        if (stub.live === false) return refuse(route, 'not_live');
        state.handedOut.add(file.id);
      }
      return route.fulfill({ status: 204 });
    }
    if (part === undefined) {
      if (method === 'DELETE') {
        found.removed = true;
        return route.fulfill({ status: 204 });
      }
      const change = request.postDataJSON() as DeckFileChange;
      if (change.name === '') return refuse(route, 'file_name_invalid');
      if ((change.note?.length ?? 0) > 300) return refuse(route, 'note_too_long');
      const same = change.name === undefined ? undefined : taken(change.name, found);
      if (same) {
        return refuse(route, 'file_name_taken', same.detail.file.name, same.detail.file.id);
      }
      if (change.name !== undefined) file.name = change.name;
      if (change.note !== undefined) file.note = change.note === '' ? null : change.note;
      if (change.audience !== undefined) file.audience = change.audience;
    } else if (part === 'slides') {
      const slide = slides.find((s) => s.id === arg);
      if (!slide) return refuse(route, 'slide_unknown');
      file.slides = file.slides.filter((s) => s.id !== arg);
      if (method === 'PUT') {
        file.slides = [...file.slides, { ...slide }].sort((a, b) => a.number - b.number);
      }
    } else if (verb === 'use') {
      const number = Number(arg);
      const version = found.detail.versions.find((v) => v.number === number);
      if (!version) return refuse(route, 'version_not_found');
      use(found.detail, number);
    } else {
      if (size() === '0 B') return refuse(route, 'file_empty');
      const number = Math.max(...found.detail.versions.map((v) => v.number)) + 1;
      found.detail.versions.unshift(versionOf(number, size(), false));
      use(found.detail, number);
    }
    return route.fulfill({ json: file });
  });
  return state;
}

function versionOf(number: number, size: string, inUse: boolean) {
  return {
    number,
    size,
    actor: 'Sam Rivera',
    actorKind: 'person' as const,
    isMe: true,
    atLabel: 'just now',
    inUse,
  };
}

function use(detail: DeckFileDetail, number: number) {
  for (const version of detail.versions) version.inUse = version.number === number;
  detail.file.version = number;
  detail.file.size = detail.versions.find((v) => v.inUse)!.size;
}

// notes.pdf, then notes (2).pdf, notes (3).pdf and so on.
function freeName(name: string, isTaken: (candidate: string) => boolean): string {
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : '';
  let candidate = name;
  for (let n = 2; isTaken(candidate); n += 1) candidate = `${stem} (${n})${extension}`;
  return candidate;
}

function refuse(route: Route, error: DeckFileRefusal, name = '', file?: string) {
  const [status, message] = REFUSALS[error];
  return route.fulfill({
    status,
    json: { error, message: message.replace('{name}', name), ...(file ? { file } : {}) },
  });
}
