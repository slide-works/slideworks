import type { PlaybookFailure, PlaybookWrite } from '../types';

export type PlaybookSave = {
  saving: boolean;
  // The refusal of the last save, null when it went through.
  failure: PlaybookFailure | null;
  save(write: PlaybookWrite): Promise<void>;
};

// Saves the form: POST for a new playbook, PUT with the loaded revision otherwise, and the 409 conflict flow (re-GET without
// replacing the form, "Reload theirs", "Save mine over it"). the hook takes the view, `isNew` and `onSaved` once it has a body.
// TODO: those parameters, the calls and the conflict flow.
export function usePlaybookSave(): PlaybookSave {
  return { saving: false, failure: null, save: () => Promise.resolve() };
}
