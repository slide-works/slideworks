import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPlaybook, getPlaybook, playbookFailure, savePlaybook } from '../api';
import type { PlaybookEditorView, PlaybookFailure, PlaybookWrite } from '../types';

export type PlaybookSaveOptions = {
  // The playbook the form loaded: its id and revision are what a save goes against.
  view: PlaybookEditorView;
  isNew: boolean;
  // Replaces the editor's `view`.
  onSaved(next: PlaybookEditorView): void;
};

export type PlaybookSave = {
  saving: boolean;
  // The refusal of the last save, null when it went through. A 409 is `conflict`, not a failure.
  failure: PlaybookFailure | null;
  // The playbook as it is on the server now, when a save found it changed after the form loaded it; null otherwise.
  conflict: PlaybookEditorView | null;
  save(write: PlaybookWrite): Promise<void>;
  // "Save mine over it": saves the form again against the conflict's revision.
  saveOver(write: PlaybookWrite): Promise<void>;
  // "Reload theirs": hands the conflict's view to onSaved, so the form shows it.
  reloadTheirs(): void;
};

export type SaveOutcome =
  | { kind: 'saved'; view: PlaybookEditorView }
  | { kind: 'conflict'; fresh: PlaybookEditorView }
  | { kind: 'failed'; failure: PlaybookFailure };

const STALE_STATUS = 409;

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
export function usePlaybookSave({ view, isNew, onSaved }: PlaybookSaveOptions): PlaybookSave {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<PlaybookFailure | null>(null);
  const [conflict, setConflict] = useState<PlaybookEditorView | null>(null);

  const run = useCallback(
    async (write: PlaybookWrite, revision: number) => {
      setSaving(true);
      setFailure(null);
      const outcome = await runSave(isNew ? null : view.id, revision, write);
      setSaving(false);
      if (outcome.kind === 'saved') {
        setConflict(null);
        onSaved(outcome.view);
        if (isNew) void navigate(`/playbooks/${encodeURIComponent(outcome.view.id)}`);
      } else if (outcome.kind === 'conflict') {
        setConflict(outcome.fresh);
      } else {
        setFailure(outcome.failure);
      }
    },
    [isNew, view.id, onSaved, navigate],
  );

  return {
    saving,
    failure,
    conflict,
    save: (write) => run(write, view.revision),
    saveOver: (write) => run(write, conflict?.revision ?? view.revision),
    reloadTheirs: () => {
      if (conflict === null) return;
      setFailure(null);
      onSaved(conflict);
      setConflict(null);
    },
  };
}
