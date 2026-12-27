import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPlaybook, getPlaybook, playbookFailure, savePlaybook } from '../api';
import type { PlaybookEditorView, PlaybookFailure, PlaybookWrite } from '../types';
import { useStillHere } from '../useStillHere';

export type PlaybookSaveOptions = {
  // The playbook the form loaded: its id and revision are what a save goes against.
  view: PlaybookEditorView;
  isNew: boolean;
  // Replaces the editor's `view`.
  onSaved(next: PlaybookEditorView): void;
  // The router state the saved new playbook is opened with.
  carried?(): unknown;
  // Opens the saved new playbook past the leave guard: what isn't saved goes with it, in `carried`.
  leave(go: () => void): void;
};

export type PlaybookSave = {
  saving: boolean;
  // The refusal of the last save, null when it went through. A 409 is `conflict`, not a failure.
  failure: PlaybookFailure | null;
  // The playbook as it is on the server now, when a save found it changed after the form loaded it; null otherwise.
  conflict: PlaybookEditorView | null;
  // The server's message when a public playbook would use the owner's private pages (D20); null otherwise. Not a failure:
  // the form offers "Make both public".
  privatePages: string | null;
  save(write: PlaybookWrite): Promise<void>;
  // Drops the last refusal, once the person changes the field it was about.
  clearFailure(): void;
  // "Save mine over it": saves the form again against the conflict's revision.
  saveOver(write: PlaybookWrite): Promise<void>;
  // "Make both public": saves the form again with makePagesPublic, against the revision the refused save used.
  confirmPublic(write: PlaybookWrite): Promise<void>;
  // Closes the private-pages offer without saving.
  cancelPublic(): void;
  // "Reload theirs": hands the conflict's view to onSaved, so the form shows it.
  reloadTheirs(): void;
};

export type SaveOutcome =
  | { kind: 'saved'; view: PlaybookEditorView }
  | { kind: 'conflict'; fresh: PlaybookEditorView }
  | { kind: 'privatePages'; message: string }
  | { kind: 'failed'; failure: PlaybookFailure };

const STALE_STATUS = 409;
const PRIVATE_PAGES = 'private_pages';

// One save, without any state: POST when `id` is null, else PUT with `revision`. A 409 re-GETs the playbook (the form is not
// replaced) and hands it back as the conflict; any other refusal is a failure with the server's field and message.
export async function runSave(
  id: string | null,
  revision: number,
  write: PlaybookWrite,
): Promise<SaveOutcome> {
  try {
    if (id === null) return { kind: 'saved', view: await createPlaybook(write) };
    return { kind: 'saved', view: await savePlaybook(id, { ...write, revision }) };
  } catch (error) {
    const failure = playbookFailure(error);
    if (failure.error === PRIVATE_PAGES) return { kind: 'privatePages', message: failure.message };
    if (id === null || failure.status !== STALE_STATUS) return { kind: 'failed', failure };
    try {
      return { kind: 'conflict', fresh: await getPlaybook(id) };
    } catch (reread) {
      return { kind: 'failed', failure: playbookFailure(reread) };
    }
  }
}

// Saves the form: POST for a new playbook (then opens /playbooks/{id}), PUT with the loaded revision otherwise, and the 409
// conflict flow (re-GET without replacing the form, "Reload theirs", "Save mine over it").
export function usePlaybookSave({
  view,
  isNew,
  onSaved,
  carried,
  leave,
}: PlaybookSaveOptions): PlaybookSave {
  const navigate = useNavigate();
  const here = useStillHere();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<PlaybookFailure | null>(null);
  const [conflict, setConflict] = useState<PlaybookEditorView | null>(null);
  const [privatePages, setPrivatePages] = useState<string | null>(null);
  // The revision the refused save went against, which "Make both public" saves against again.
  const [refusedRevision, setRefusedRevision] = useState(view.revision);

  const run = useCallback(
    async (write: PlaybookWrite, revision: number) => {
      setSaving(true);
      setFailure(null);
      setPrivatePages(null);
      const outcome = await runSave(isNew ? null : view.id, revision, write);
      setSaving(false);
      if (outcome.kind === 'saved') {
        setConflict(null);
        onSaved(outcome.view);
        if (isNew && here.current) {
          const path = `/playbooks/${encodeURIComponent(outcome.view.id)}`;
          leave(() => void navigate(path, { state: carried?.() }));
        }
      } else if (outcome.kind === 'conflict') {
        setConflict(outcome.fresh);
      } else if (outcome.kind === 'privatePages') {
        setRefusedRevision(revision);
        setPrivatePages(outcome.message);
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
    privatePages,
    save: (write) => run(write, view.revision),
    clearFailure: () => setFailure(null),
    saveOver: (write) => run(write, conflict?.revision ?? view.revision),
    confirmPublic: (write) => run({ ...write, makePagesPublic: true }, refusedRevision),
    cancelPublic: () => setPrivatePages(null),
    reloadTheirs: () => {
      if (conflict === null) return;
      setFailure(null);
      onSaved(conflict);
      setConflict(null);
    },
  };
}
