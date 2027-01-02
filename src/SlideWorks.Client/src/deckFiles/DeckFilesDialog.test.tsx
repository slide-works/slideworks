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

const show = (fileId: string | null) =>
  act(() =>
    root.render(
      <DeckFilesContext.Provider
        value={{ title: 'Sample', window: { fileId, message: null } } as DeckFiles}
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
});
