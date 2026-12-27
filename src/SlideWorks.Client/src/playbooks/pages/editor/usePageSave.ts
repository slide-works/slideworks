import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPage, getPage, pageFailure, savePage } from '../api';
import type { PageEditorView, PageFailure, PageWrite } from '../types';
import { useStillHere } from '../../useStillHere';

export type PageSaveOptions = {
  // The page the form loaded: its id and revision are what a save goes against.
  view: PageEditorView;
  isNew: boolean;
  // Replaces the editor's `view`.
  onSaved(next: PageEditorView): void;
  // The router state the saved new page is opened with.
  carried?(): unknown;
  // The leave guard's way past its question, for the move after a create. Left out, the screen has no guard.
  leave?(go: () => void): void;
};

// The page as it is on the server now, with the sentence the server gave for the 409.
export type PageConflict = { fresh: PageEditorView; message: string };

export type PageSave = {
  saving: boolean;
  // The refusal of the last save, null when it went through. A 409 is `conflict`, not a failure.
  failure: PageFailure | null;
  conflict: PageConflict | null;
  save(write: PageWrite): Promise<void>;
  // "Save mine over it": saves the form again against the conflict's revision.
  saveOver(write: PageWrite): Promise<void>;
  // "Load their version": hands the conflict's view to onSaved, so the form shows it.
  loadTheirs(): void;
};

export type PageSaveOutcome =
  | { kind: 'saved'; view: PageEditorView }
  | { kind: 'conflict'; conflict: PageConflict }
  | { kind: 'failed'; failure: PageFailure };

const STALE_STATUS = 409;

// One save, without any state: POST when `id` is null, else PUT with `revision`. A 409 re-GETs the page (the form is not
// replaced) and hands it back as the conflict; any other refusal is a failure with the server's field and message.
export async function runPageSave(
  id: string | null,
  revision: number,
  write: PageWrite,
): Promise<PageSaveOutcome> {
  try {
    if (id === null) return { kind: 'saved', view: await createPage(write) };
    return { kind: 'saved', view: await savePage(id, { ...write, revision }) };
  } catch (error) {
    const failure = pageFailure(error);
    if (id === null || failure.status !== STALE_STATUS) return { kind: 'failed', failure };
    try {
      return { kind: 'conflict', conflict: { fresh: await getPage(id), message: failure.message } };
    } catch (reread) {
      return { kind: 'failed', failure: pageFailure(reread) };
    }
  }
}

// Saves the form: POST for a new page (then opens /playbooks/pages/{id}), PUT with the loaded revision otherwise, and the
// 409 conflict flow (re-GET without replacing the form, "Load their version", "Save mine over it").
export function usePageSave(options: PageSaveOptions): PageSave {
  const { view, isNew, onSaved, carried, leave } = options;
  const navigate = useNavigate();
  const here = useStillHere();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<PageFailure | null>(null);
  const [conflict, setConflict] = useState<PageConflict | null>(null);

  const run = useCallback(
    async (write: PageWrite, revision: number) => {
      setSaving(true);
      setFailure(null);
      const outcome = await runPageSave(isNew ? null : view.id, revision, write);
      setSaving(false);
      if (outcome.kind === 'saved') {
        setConflict(null);
        onSaved(outcome.view);
        if (isNew && here.current) {
          const path = `/playbooks/pages/${encodeURIComponent(outcome.view.id)}`;
          const open = () => void navigate(path, { state: carried?.() });
          if (leave) leave(open);
          else open();
        }
      } else if (outcome.kind === 'conflict') {
        setConflict(outcome.conflict);
      } else {
        setFailure(outcome.failure);
      }
    },
    [isNew, view.id, onSaved, navigate, carried, leave, here],
  );

  return {
    saving,
    failure,
    conflict,
    save: (write) => run(write, view.revision),
    saveOver: (write) => run(write, conflict?.fresh.revision ?? view.revision),
    loadTheirs: () => {
      if (conflict === null) return;
      setFailure(null);
      onSaved(conflict.fresh);
      setConflict(null);
    },
  };
}
