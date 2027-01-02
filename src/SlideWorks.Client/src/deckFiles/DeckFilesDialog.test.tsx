import { act, useEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeckFilesDialog } from './DeckFilesDialog';
import { DeckFilesContext, type DeckFiles } from './useDeckFiles';

// Faces that put focus on something of their own, as the window's faces do after an action of theirs.
function Face({ name }: { name: string }) {
  const own = useRef<HTMLButtonElement>(null);
  useEffect(() => own.current?.focus(), []);
  return (
    <button ref={own} type="button">
      {name}
    </button>
  );
}
vi.mock('./FileList', () => ({ FileList: () => <Face name="on the list" /> }));
vi.mock('./FileDetail', () => ({ FileDetail: () => <Face name="on the file" /> }));

let container: HTMLDivElement;
let root: Root;

const show = (fileId: string | null, finished: DeckFiles['finished'] = null) =>
  act(() =>
    root.render(
      <DeckFilesContext.Provider
        value={
          {
            title: 'Sample',
            items: [] as DeckFiles['items'],
            window: { fileId, message: null },
            finished,
          } as DeckFiles
        }
      >
        <DeckFilesDialog />
      </DeckFilesContext.Provider>,
    ),
  );

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('DeckFilesDialog', () => {
  it('leaves focus where a face put it, on opening and on the other face', async () => {
    await show(null);
    expect(document.activeElement?.textContent).toBe('on the list');

    await show('df_one');
    expect(document.activeElement?.textContent).toBe('on the file');
  });

  // The same file replaced twice with the window open: a live region says a sentence again only if it changes.
  it('says the same sentence again for another upload', async () => {
    const said = () => container.querySelector('[data-testid="deck-files-finished"] > span');

    await show('df_one', { key: 'upload-1', name: 'notes.pdf' });
    const first = said();
    expect(first?.textContent).toBe('notes.pdf is uploaded.');
    await show('df_one', { key: 'upload-1', name: 'notes.pdf' });
    expect(said()).toBe(first);

    await show('df_one', { key: 'upload-2', name: 'notes.pdf' });
    expect(said()?.textContent).toBe('notes.pdf is uploaded.');
    expect(said()).not.toBe(first);
  });
});
