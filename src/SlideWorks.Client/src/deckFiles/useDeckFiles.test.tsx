import { act, useLayoutEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import * as api from './api';
import type { DeckFileView } from './types';
import { useDeckFiles, type DeckFiles, type DeckFilesPage } from './useDeckFiles';

// The routes are the component tests' business (deckFilesPlaces.spec.tsx, with stubDeckFilesApi): here each call is held
// until the test answers it, to order the answers.
vi.mock('./api', async (original) => ({
  ...(await original<typeof api>()),
  addDeckFile: vi.fn(),
  replaceDeckFile: vi.fn(),
  linkDeckFile: vi.fn(),
  changeDeckFile: vi.fn(),
  removeDeckFile: vi.fn(),
}));

type Sent = {
  what: 'add' | 'replace';
  target: string;
  options: api.AddDeckFileOptions;
  signal: AbortSignal;
  progress(percent: number): void;
  answer(file: DeckFileView): Promise<void>;
  refuse(status: number, error: string, message: string, file?: string): Promise<void>;
};

const file = (name: string, over: Partial<DeckFileView> = {}): DeckFileView => ({
  id: `df_${name}`,
  name,
  kind: 'PDF',
  size: '1 KB',
  audience: false,
  note: null,
  slides: [],
  version: 1,
  ...over,
});

let sent: Sent[];
let host: Root;
let files: DeckFiles;
let page: DeckFilesPage & { rereads: number };

function held(
  what: Sent['what'],
  target: string,
  options: api.AddDeckFileOptions,
  progress: (percent: number) => void,
  signal: AbortSignal,
) {
  return new Promise<DeckFileView>((resolve, reject) => {
    sent.push({
      what,
      target,
      options,
      signal,
      progress: (percent) => act(() => progress(percent)),
      answer: (answer) => act(async () => resolve(answer)),
      refuse: (status, error, message, taken) =>
        act(async () =>
          reject(
            new api.DeckFileUploadError(
              message,
              status,
              { code: error, detail: message },
              taken ?? null,
            ),
          ),
        ),
    });
  });
}

function Probe({ deckId }: { deckId: string }) {
  const result = useDeckFiles(deckId, page);
  useLayoutEffect(() => {
    files = result;
  });
  return null;
}

const render = (deckId = 'one') => act(() => host.render(<Probe deckId={deckId} />));

// The deck page's part: it holds the list the hook changes, and counts the reads it is asked for.
function pageWith(items: DeckFileView[]) {
  page = {
    view: { items, max: 20, bytesMax: 100 },
    title: 'Sample',
    slides: [{ id: 's1', number: 1, headline: null }],
    rereads: 0,
    signal: 0,
    show: (_deck, update) => {
      page = { ...page, view: { ...page.view!, items: update(page.view!.items) } };
    },
    reread: () => {
      page.rereads += 1;
    },
  };
}

const chosen = (name: string, body = 'x') => new File([body], name);
const add = (names: string[], options?: { slide?: string }) =>
  act(() =>
    files.add(
      names.map((name) => chosen(name)),
      options,
    ),
  );
const states = () => files.uploads.map((upload) => `${upload.name} ${upload.state}`);
const names = () => page.view!.items.map((item) => item.name);

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  sent = [];
  vi.mocked(api.addDeckFile).mockImplementation((_deck, name, _file, progress, signal, options) =>
    held('add', name, options ?? {}, progress, signal),
  );
  vi.mocked(api.replaceDeckFile).mockImplementation((_deck, id, _file, progress, signal) =>
    held('replace', id, {}, progress, signal),
  );
  pageWith([file('notes.pdf')]);
  host = createRoot(document.createElement('div'));
  await render();
});

afterEach(() => {
  act(() => host.unmount());
  vi.resetAllMocks();
});

describe('useDeckFiles', () => {
  it('sends two files one after the other', async () => {
    await add(['a.pdf', 'b.pdf']);

    expect(sent.map((s) => s.target)).toEqual(['a.pdf']);
    sent[0].progress(62);
    expect(files.uploads.map((u) => u.percent)).toEqual([62, 0]);

    await sent[0].answer(file('a.pdf'));

    expect(sent.map((s) => s.target)).toEqual(['a.pdf', 'b.pdf']);
    expect(states()).toEqual(['b.pdf sending']);
    expect(files.finished).toEqual({ key: 'upload-1', name: 'a.pdf' });
  });

  it('tells two replacements of one file apart', async () => {
    const replace = async (slide: string) => {
      await add(['notes.pdf'], { slide });
      act(() => files.answer(files.uploads[0].key, 'replace'));
      await sent.at(-1)!.answer(file('notes.pdf', { slides: [{ id: slide, number: 1 }] }));
      return files.finished;
    };

    expect(await replace('s1')).toEqual({ key: 'upload-1', name: 'notes.pdf', slide: 's1' });
    expect(await replace('s2')).toEqual({ key: 'upload-2', name: 'notes.pdf', slide: 's2' });
  });

  it('shows a finished upload at once and reads the page again', async () => {
    await add(['a.pdf']);
    const before = files.changes;

    await sent[0].answer(file('a.pdf'));

    expect(names()).toEqual(['a.pdf', 'notes.pdf']);
    expect(page.rereads).toBe(1);
    expect(files.changes).toBe(before + 1);
  });

  it('asks about a taken name without holding up the next file', async () => {
    await add(['NOTES.pdf', 'b.pdf'], { slide: 's1' });

    expect(states()).toEqual(['NOTES.pdf asking', 'b.pdf sending']);
    expect(files.uploads[0].message).toBe('This deck already has notes.pdf.');
    expect(sent.map((s) => s.target)).toEqual(['b.pdf']);

    await sent[0].answer(file('b.pdf'));

    expect(states()).toEqual(['NOTES.pdf asking']);
    expect(sent).toHaveLength(1);
  });

  it('asks the same question on a 409, and replaces that file and links the slide', async () => {
    await add(['a.pdf'], { slide: 's1' });

    await sent[0].refuse(409, 'file_name_taken', 'This deck already has a.pdf.', 'df_theirs');

    expect(states()).toEqual(['a.pdf asking']);
    expect(files.uploads[0].message).toBe('This deck already has a.pdf.');
    expect(page.rereads).toBe(1);
    vi.mocked(api.linkDeckFile).mockResolvedValue(
      file('renamed.pdf', { id: 'df_theirs', slides: [{ id: 's1', number: 1 }] }),
    );

    act(() => files.answer(files.uploads[0].key, 'replace'));
    expect(sent[1]).toMatchObject({ what: 'replace', target: 'df_theirs' });
    await sent[1].answer(file('renamed.pdf', { id: 'df_theirs', version: 2 }));

    expect(api.linkDeckFile).toHaveBeenCalledWith('one', 'df_theirs', 's1');
    expect(files.uploads).toEqual([]);
    expect(page.view!.items[0].slides).toEqual([{ id: 's1', number: 1 }]);
  });

  it('keeps both when asked to, and cancels the question when asked to', async () => {
    await add(['notes.pdf']);
    await add(['notes.pdf']);

    act(() => files.answer(files.uploads[0].key, 'both'));
    act(() => files.answer(files.uploads[1].key, 'cancel'));

    expect(sent.map((s) => [s.target, s.options.keepBoth])).toEqual([['notes.pdf', true]]);
    expect(states()).toEqual(['notes.pdf sending']);
  });

  it('shows the sentence of any other refusal, until it is dismissed', async () => {
    await add(['a.pdf']);

    await sent[0].refuse(409, 'files_full', 'This deck has 20 files.');

    expect(states()).toEqual(['a.pdf refused']);
    expect(files.uploads[0].message).toBe('This deck has 20 files.');
    act(() => files.dismiss(files.uploads[0].key));
    expect(files.uploads).toEqual([]);
  });

  it('refuses a file over the limit without sending it', async () => {
    await act(() => files.add([chosen('big.pdf', 'x'.repeat(101))]));

    expect(states()).toEqual(['big.pdf refused']);
    expect(files.uploads[0].message).toBe(
      'That file is over 50 MB. Link to it from a slide instead.',
    );
    expect(sent).toEqual([]);
  });

  it('cancels the file being sent, reads the page again and goes on', async () => {
    await add(['a.pdf', 'b.pdf']);
    sent[0].progress(100);

    act(() => files.cancel(files.uploads[0].key));

    expect(sent[0].signal.aborted).toBe(true);
    expect(page.rereads).toBe(1);
    expect(sent.map((s) => s.target)).toEqual(['a.pdf', 'b.pdf']);
    // Its late answer changes nothing.
    await sent[0].answer(file('a.pdf'));
    expect(names()).toEqual(['notes.pdf']);
    expect(states()).toEqual(['b.pdf sending']);
  });

  it('drops what is left when the deck changes, and its late answer changes nothing', async () => {
    await add(['a.pdf', 'b.pdf']);
    pageWith([file('other.pdf')]);

    await render('two');

    expect(sent[0].signal.aborted).toBe(true);
    expect(files.uploads).toEqual([]);
    await sent[0].answer(file('a.pdf'));
    expect(names()).toEqual(['other.pdf']);
    expect(page.rereads).toBe(0);
    expect(sent).toHaveLength(1);
    // The new deck's queue starts at once.
    await add(['c.pdf']);
    expect(sent.map((s) => s.target)).toEqual(['a.pdf', 'c.pdf']);
  });

  it('remembers a removed file for Undo until the window closes', async () => {
    vi.mocked(api.removeDeckFile).mockResolvedValue(undefined);
    act(() => files.open('df_notes.pdf'));

    await act(() => files.remove('df_notes.pdf'));

    expect(files.removed).toEqual({ id: 'df_notes.pdf', name: 'notes.pdf' });
    expect(files.window).toEqual({ fileId: null, message: null });
    expect(names()).toEqual([]);
    act(() => files.close());
    expect(files.removed).toBeNull();
  });

  it('goes back to the list with the sentence when the changed file has gone', async () => {
    vi.mocked(api.changeDeckFile).mockRejectedValue(
      new ApiError('gone', 404, {
        code: 'file_not_found',
        detail: 'That file is no longer in this deck.',
      }),
    );
    act(() => files.open('df_notes.pdf'));

    const failure = await act(() => files.change('df_notes.pdf', { note: 'Print it' }));

    expect(failure?.status).toBe(404);
    expect(files.window).toEqual({
      fileId: null,
      message: 'That file is no longer in this deck.',
    });
  });

  const gone = () =>
    new ApiError('gone', 404, {
      code: 'file_not_found',
      detail: 'That file is no longer in this deck.',
    });

  it('leaves the window on another file when a late 404 is about the one before', async () => {
    let refuse!: (error: unknown) => void;
    vi.mocked(api.changeDeckFile).mockReturnValue(
      new Promise((_resolve, reject) => (refuse = reject)),
    );
    act(() => files.open('df_notes.pdf'));
    let answer!: Promise<unknown>;
    act(() => {
      answer = files.change('df_notes.pdf', { note: 'Print it' });
    });
    act(() => files.open('df_other'));

    await act(async () => {
      refuse(gone());
      await answer;
    });

    expect(files.window).toEqual({ fileId: 'df_other', message: null });
    expect(page.rereads).toBe(1);
  });

  it('says only that the file was removed when the read of its going came first', async () => {
    let answer!: () => void;
    vi.mocked(api.removeDeckFile).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    act(() => files.open('df_notes.pdf'));
    let removing!: Promise<unknown>;
    act(() => {
      removing = files.remove('df_notes.pdf');
    });
    act(() => files.backToList('That file is no longer in this deck.'));
    expect(files.window?.message).toBe('That file is no longer in this deck.');

    await act(async () => {
      answer();
      await removing;
    });

    expect(files.window).toEqual({ fileId: null, message: null });
    expect(files.removed?.name).toBe('notes.pdf');
  });

  it('does not read the page again for a file cancelled before all of it was sent', async () => {
    await add(['a.pdf']);
    sent[0].progress(62);

    act(() => files.cancel(files.uploads[0].key));

    expect(sent[0].signal.aborted).toBe(true);
    expect(files.uploads).toEqual([]);
    expect(page.rereads).toBe(0);
  });

  it('says a replacement is in when the link after it is refused', async () => {
    vi.mocked(api.linkDeckFile).mockRejectedValue(
      new ApiError('unknown', 400, {
        code: 'slide_unknown',
        detail: 'That slide is no longer in the deck.',
      }),
    );
    await add(['notes.pdf'], { slide: 's1' });
    act(() => files.answer(files.uploads[0].key, 'replace'));

    await sent[0].answer(file('notes.pdf', { version: 2 }));

    expect(files.finished).toEqual({ key: 'upload-1', name: 'notes.pdf', slide: 's1' });
    expect(files.uploads[0].message).toBe('That slide is no longer in the deck.');
  });

  // The server's own examples: DeckFileNamesTests.Size_ShouldReadInTheNearestUnit.
  it.each([
    [1, '1 B'],
    [86016, '84 KB'],
    [1023, '1023 B'],
    [1024, '1 KB'],
    [1_048_524, '1023.9 KB'],
    [1_048_525, '1 MB'],
    [1_048_575, '1 MB'],
    [1_048_576, '1 MB'],
    [1_258_291, '1.2 MB'],
    [52_428_800, '50 MB'],
  ])('labels %i bytes as %s, as the server does', async (bytes, label) => {
    const sized = chosen('a.pdf');
    Object.defineProperty(sized, 'size', { value: bytes });

    await act(() => files.add([sized]));

    expect(files.uploads.map((upload) => upload.size)).toEqual([label]);
  });

  it('refuses a dropped folder and adds the files beside it', async () => {
    const item = (name: string, isDirectory: boolean) => ({
      getAsFile: () => chosen(name),
      webkitGetAsEntry: () => ({ isDirectory }),
    });
    const data = { items: [item('photos', true), item('a.pdf', false)] };

    await act(() => files.drop(data as unknown as DataTransfer));

    expect(states()).toEqual(['photos refused', 'a.pdf sending']);
    expect(files.uploads[0].message).toBe(
      "Folders can't be added. Add the files, or a ZIP of the folder.",
    );
    expect(sent.map((s) => s.target)).toEqual(['a.pdf']);
  });
});
