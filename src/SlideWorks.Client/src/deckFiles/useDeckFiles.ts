// A deck's files on the deck page (SW-569 C6): the one caller of the routes that change them. DeckPage holds it, so an
// upload goes on with every window closed, and hands it down as DeckFilesContext. A file's detail is useDeckFile.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  addDeckFile,
  changeDeckFile,
  deckFileContentUrl,
  deckFileFailure,
  linkDeckFile,
  removeDeckFile,
  replaceDeckFile,
  restoreDeckFile,
  switchDeckFileVersion,
  unlinkDeckFile,
} from './api';
import type { DeckFileChange, DeckFileFailure, DeckFilesView, DeckFileView } from './types';

export type DeckFileUpload = {
  key: string;
  name: string;
  // A label, such as 38.4 MB.
  size: string;
  percent: number;
  // 'sending' also while it waits its turn, at 0%.
  state: 'sending' | 'asking' | 'refused';
  // The sentence to show when asking or refused.
  message: string | null;
  // The id of the slide it was added from.
  slide?: string;
  // The id of the file this is a new version of.
  fileId?: string;
};

// An upload that went in: its own key, and the slide it started from.
export type DeckFileFinished = { key: string; name: string; slide?: string };

export type DeckFilesSlide = { id: string; number: number; headline: string | null };

// The Files window: on the list (fileId null) or on one file. message is shown on the list.
export type DeckFilesWindow = { fileId: string | null; message: string | null };

// null when it worked.
export type DeckFileResult = Promise<DeckFileFailure | null>;

export type DeckFiles = {
  deckId: string;
  title: string;
  slides: DeckFilesSlide[];
  items: DeckFileView[];
  max: number;
  bytesMax: number;
  // The files_full sentence when the deck holds the most it can, else null.
  full: string | null;
  uploads: DeckFileUpload[];
  // The last upload that went in, to be said once.
  finished: DeckFileFinished | null;
  // The file just removed, for Undo.
  removed: { id: string; name: string } | null;
  // Goes up when a file may have changed: a change of ours, a filesChanged event, a reconnect.
  changes: number;
  window: DeckFilesWindow | null;

  open(fileId?: string): void;
  close(): void;
  // The window goes to the list, showing the sentence if one is given.
  backToList(message?: string): void;

  add(files: Iterable<File>, options?: { slide?: string }): void;
  // What was dropped: its files are added, and a folder is refused.
  drop(data: DataTransfer, options?: { slide?: string }): void;
  replace(fileId: string, file: File): void;
  answer(key: string, answer: 'replace' | 'both' | 'cancel'): void;
  cancel(key: string): void;
  dismiss(key: string): void;

  change(fileId: string, patch: DeckFileChange): DeckFileResult;
  link(fileId: string, slideId: string): DeckFileResult;
  unlink(fileId: string, slideId: string): DeckFileResult;
  use(fileId: string, number: number): DeckFileResult;
  remove(fileId: string): DeckFileResult;
  restore(fileId: string): DeckFileResult;
  contentUrl(fileId: string, number: number): string;
};

export const DECK_FILE_SENTENCES = {
  folder: "Folders can't be added. Add the files, or a ZIP of the folder.",
  tooLarge: 'That file is over 50 MB. Link to it from a slide instead.',
  full: (max: number) =>
    `This deck has ${max} files, which is the most it can hold. Remove one first.`,
  taken: (name: string) => `This deck already has ${name}.`,
};

// null for a person who can't edit the deck: they see no files.
export const DeckFilesContext = createContext<DeckFiles | null>(null);
export const useDeckFilesContext = () => useContext(DeckFilesContext);

// What the deck page gives the hook.
export type DeckFilesPage = {
  // null while the deck is not loaded.
  view: DeckFilesView | null;
  title: string;
  slides: DeckFilesSlide[];
  // Shows a change to the list at once, on the page's view of this deck.
  show(deckId: string, update: (items: DeckFileView[]) => DeckFileView[]): void;
  // Reads the page again; a read that began before this is dropped.
  reread(): void;
  // Goes up on a filesChanged event and on a join of the deck.
  signal: number;
};

type Job = DeckFileUpload & {
  // Missing for a folder, which is refused and never sent.
  source?: File;
  keepBoth?: boolean;
  // The file that has the name, while asking.
  taken?: string;
  // The slide a replaced file is to be linked to.
  linkTo?: string;
  request?: AbortController;
};

type State = {
  deck: string;
  uploads: DeckFileUpload[];
  finished: DeckFileFinished | null;
  removed: { id: string; name: string } | null;
  changes: number;
  window: DeckFilesWindow | null;
};

const emptyState = (deck: string): State => ({
  deck,
  uploads: [],
  finished: null,
  removed: null,
  changes: 0,
  window: null,
});

const KB = 1024;
const MB = KB * KB;
const tenth = (value: number) => Math.round(value * 10) / 10;

// The server's DeckFileNames.SizeLabel, so an upload reads as its file will.
const sizeLabel = (bytes: number) => {
  if (bytes < KB) return `${bytes} B`;
  // Under a MB only while the KB shown stays under 1024.
  if (tenth(bytes / KB) < KB) return `${tenth(bytes / KB)} KB`;
  return `${tenth(bytes / MB)} MB`;
};

// The server's order: first slide number, files with no slide last, then name.
const inOrder = (a: DeckFileView, b: DeckFileView) =>
  (a.slides[0]?.number ?? Number.MAX_SAFE_INTEGER) -
    (b.slides[0]?.number ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name);

const put = (items: DeckFileView[], file: DeckFileView) =>
  [...items.filter((item) => item.id !== file.id), file].sort(inOrder);

const named = (items: DeckFileView[], name: string) =>
  items.find((item) => item.name.toLowerCase() === name.toLowerCase());

const shown = ({ key, name, size, percent, state, message, slide, fileId }: Job) => ({
  key,
  name,
  size,
  percent,
  state,
  message,
  ...(slide !== undefined && { slide }),
  ...(fileId !== undefined && { fileId }),
});

export function useDeckFiles(deckId: string, page: DeckFilesPage): DeckFiles {
  const [stored, setState] = useState(() => emptyState(deckId));
  if (stored.deck !== deckId) setState(emptyState(deckId));
  const state = stored.deck === deckId ? stored : emptyState(deckId);

  // The list as last read or changed: newer than the drawn one between a change's answer and the next render.
  const items = useRef<DeckFileView[]>([]);
  const latestPage = useRef(page);
  useLayoutEffect(() => {
    latestPage.current = page;
    items.current = page.view?.items ?? [];
  }, [page]);

  const jobs = useRef<Job[]>([]);
  // The job being sent.
  const active = useRef<Job | null>(null);
  const nextKey = useRef(0);
  // Goes up when the deck changes or the page goes: an answer from before is dropped.
  const generation = useRef(0);

  useEffect(
    () => () => {
      generation.current += 1;
      jobs.current.forEach((job) => job.request?.abort());
      jobs.current = [];
      active.current = null;
    },
    [deckId],
  );

  const patch = (change: (current: State) => Partial<State>) =>
    setState((current) => (current.deck === deckId ? { ...current, ...change(current) } : current));
  const publish = () => {
    const uploads = jobs.current.map(shown);
    patch(() => ({ uploads }));
  };

  // A change's own answer shows at once, and the page is read again so an older read can't undo it.
  const apply = (update: (list: DeckFileView[]) => DeckFileView[]) => {
    items.current = update(items.current);
    latestPage.current.show(deckId, update);
    latestPage.current.reread();
    patch((current) => ({ changes: current.changes + 1 }));
  };

  const drop = (job: Job) => {
    jobs.current = jobs.current.filter((other) => other !== job);
  };

  const ask = (job: Job, id: string, message: string) => {
    Object.assign(job, { state: 'asking', taken: id, message, percent: 0 });
  };

  // One file at a time. A job that asks or was refused doesn't hold up the next.
  const pump = () => {
    for (const job of jobs.current) {
      if (active.current !== null) break;
      if (job.state !== 'sending') continue;
      const same =
        job.fileId === undefined && !job.keepBoth ? named(items.current, job.name) : undefined;
      if (same) {
        ask(job, same.id, DECK_FILE_SENTENCES.taken(same.name));
        continue;
      }
      void send(job);
    }
    publish();
  };

  const send = async (job: Job) => {
    const started = generation.current;
    const request = new AbortController();
    job.request = request;
    active.current = job;
    // Cancelled, or the deck changed.
    const dropped = () => generation.current !== started || !jobs.current.includes(job);
    const progress = (percent: number) => {
      if (dropped()) return;
      job.percent = percent;
      publish();
    };
    try {
      let file =
        job.fileId === undefined
          ? await addDeckFile(deckId, job.name, job.source!, progress, request.signal, {
              ...(job.slide !== undefined && { slide: job.slide }),
              ...(job.keepBoth && { keepBoth: true }),
            })
          : await replaceDeckFile(deckId, job.fileId, job.source!, progress, request.signal);
      if (dropped()) return;
      const { linkTo } = job;
      // The upload is in, whatever a link after it answers.
      const { key, slide } = job;
      const { name } = file;
      patch(() => ({ finished: { key, name, ...(slide !== undefined && { slide }) } }));
      if (linkTo !== undefined && !file.slides.some((slide) => slide.id === linkTo)) {
        apply((list) => put(list, file));
        file = await linkDeckFile(deckId, file.id, linkTo);
        if (dropped()) return;
      }
      drop(job);
      apply((list) => put(list, file));
    } catch (error) {
      if (dropped()) return;
      const failure = deckFileFailure(error);
      if (failure.error === 'file_name_taken' && failure.file !== null) {
        ask(job, failure.file, failure.message);
      } else {
        Object.assign(job, { state: 'refused', message: failure.message });
      }
      // The list is behind the server. With no answer at all, a read would only fail too.
      if (failure.status !== 0) latestPage.current.reread();
    } finally {
      // A cancelled job has already given up its turn.
      if (active.current === job) {
        active.current = null;
        pump();
      }
    }
  };

  const queue = (
    added: Pick<Job, 'name' | 'source' | 'state' | 'message' | 'slide' | 'fileId' | 'size'>[],
  ) => {
    for (const job of added) {
      nextKey.current += 1;
      jobs.current = [...jobs.current, { ...job, key: `upload-${nextKey.current}`, percent: 0 }];
    }
    pump();
  };

  const jobFor = (source: File, options: { slide?: string; fileId?: string; name?: string }) => {
    const over = source.size > (latestPage.current.view?.bytesMax ?? Infinity);
    return {
      name: options.name ?? source.name,
      source,
      size: sizeLabel(source.size),
      state: over ? ('refused' as const) : ('sending' as const),
      message: over ? DECK_FILE_SENTENCES.tooLarge : null,
      ...(options.slide !== undefined && { slide: options.slide }),
      ...(options.fileId !== undefined && { fileId: options.fileId }),
    };
  };

  const add = (files: Iterable<File>, options: { slide?: string } = {}) => {
    const added = [...files].map((file) => jobFor(file, options));
    // A taken name is asked about now, not when its turn comes.
    queue(added);
    for (const job of jobs.current) {
      if (job.state !== 'sending' || job === active.current) continue;
      if (job.fileId !== undefined || job.keepBoth) continue;
      const same = named(items.current, job.name);
      if (same) ask(job, same.id, DECK_FILE_SENTENCES.taken(same.name));
    }
    publish();
  };

  // A call about one file.
  const run = async <T>(
    fileId: string,
    call: () => Promise<T>,
    done: (answer: T) => void,
  ): DeckFileResult => {
    const started = generation.current;
    try {
      const answer = await call();
      if (generation.current === started) done(answer);
      return null;
    } catch (error) {
      const failure = deckFileFailure(error);
      // The file, or the deck, is gone: the window leaves it and the list says why. A window that has moved on to
      // another file stays there.
      if (
        generation.current === started &&
        failure.status === 404 &&
        failure.error !== 'version_not_found'
      ) {
        patch((current) =>
          current.window === null || (current.window.fileId ?? fileId) !== fileId
            ? {}
            : { window: { fileId: null, message: failure.message } },
        );
        latestPage.current.reread();
      }
      return failure;
    }
  };
  const changed = (fileId: string, call: () => Promise<DeckFileView>) =>
    run(fileId, call, (file) => apply((list) => put(list, file)));

  return {
    deckId,
    title: page.title,
    slides: page.slides,
    items: page.view?.items ?? [],
    max: page.view?.max ?? 0,
    bytesMax: page.view?.bytesMax ?? 0,
    full:
      page.view !== null && page.view.items.length >= page.view.max
        ? DECK_FILE_SENTENCES.full(page.view.max)
        : null,
    uploads: state.uploads,
    finished: state.finished,
    removed: state.removed,
    changes: page.signal + state.changes,
    window: state.window,

    open: (fileId) =>
      patch(() => ({ window: { fileId: fileId ?? null, message: null }, finished: null })),
    close: () => patch(() => ({ window: null, removed: null, finished: null })),
    backToList: (message) =>
      patch((current) =>
        current.window === null ? {} : { window: { fileId: null, message: message ?? null } },
      ),

    add,
    drop: (data, options = {}) => {
      const files: File[] = [];
      const folders: string[] = [];
      for (const item of data.items) {
        const file = item.getAsFile();
        if (file === null) continue;
        if (item.webkitGetAsEntry()?.isDirectory) folders.push(file.name);
        else files.push(file);
      }
      queue(
        folders.map((name) => ({
          name,
          size: '',
          state: 'refused' as const,
          message: DECK_FILE_SENTENCES.folder,
          ...(options.slide !== undefined && { slide: options.slide }),
        })),
      );
      add(files, options);
    },
    replace: (fileId, file) => {
      const replaced = items.current.find((item) => item.id === fileId);
      queue([jobFor(file, { fileId, ...(replaced && { name: replaced.name }) })]);
    },
    answer: (key, answer) => {
      const job = jobs.current.find((candidate) => candidate.key === key);
      if (job?.state !== 'asking') return;
      if (answer === 'cancel') drop(job);
      else {
        Object.assign(job, { state: 'sending', message: null });
        if (answer === 'both') job.keepBoth = true;
        else {
          job.fileId = job.taken;
          job.linkTo = job.slide;
          job.name = items.current.find((item) => item.id === job.taken)?.name ?? job.name;
        }
      }
      pump();
    },
    cancel: (key) => {
      const job = jobs.current.find((candidate) => candidate.key === key);
      if (!job) return;
      drop(job);
      job.request?.abort();
      if (active.current === job) {
        active.current = null;
        // With all of it sent the server may have it already: the read decides what shows. Before that it can't, and
        // with the network down a read would only put its error in place of the page.
        if (job.percent === 100) latestPage.current.reread();
      }
      pump();
    },
    dismiss: (key) => {
      jobs.current = jobs.current.filter((job) => job.key !== key || job.state !== 'refused');
      publish();
    },

    change: (fileId, change) => changed(fileId, () => changeDeckFile(deckId, fileId, change)),
    link: (fileId, slideId) => changed(fileId, () => linkDeckFile(deckId, fileId, slideId)),
    unlink: (fileId, slideId) => changed(fileId, () => unlinkDeckFile(deckId, fileId, slideId)),
    use: (fileId, number) => changed(fileId, () => switchDeckFileVersion(deckId, fileId, number)),
    remove: (fileId) => {
      const name = items.current.find((item) => item.id === fileId)?.name ?? '';
      return run(
        fileId,
        () => removeDeckFile(deckId, fileId),
        () => {
          patch((current) => ({
            removed: { id: fileId, name },
            // On the file or on the list: a filesChanged read that beat this answer may have said the file is gone.
            ...(current.window !== null &&
              (current.window.fileId ?? fileId) === fileId && {
                window: { fileId: null, message: null },
              }),
          }));
          apply((list) => list.filter((item) => item.id !== fileId));
        },
      );
    },
    restore: (fileId) =>
      run(
        fileId,
        () => restoreDeckFile(deckId, fileId),
        (file) => {
          patch(() => ({ removed: null }));
          apply((list) => put(list, file));
        },
      ),
    contentUrl: (fileId, number) => deckFileContentUrl(deckId, fileId, number),
  };
}
