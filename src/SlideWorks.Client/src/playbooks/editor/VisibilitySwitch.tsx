import { useState } from 'react';
import { VisibilityConfirmDialog } from '../pages/VisibilityConfirmDialog';
import { playbookFailure, setPlaybookVisibility } from '../api';
import { PLAYBOOK_EDITOR_TEST_IDS } from './testIds';
import type { PlaybookVisibility } from '../types';

export type VisibilitySwitchProps = {
  playbookId: string;
  playbookName: string;
  visibility: PlaybookVisibility;
  // The visibility the server answered with, which the editor shows.
  onChanged(visibility: PlaybookVisibility): void;
};

const OPTION = 'inline-flex items-center gap-1.5 text-meta';

// The owner's Private / Public switch. Public that the server refuses with private_pages opens "Make both public" with the
// server's sentence; confirming sends makePagesPublic. Any other refusal shows the server's sentence and the switch stays
// where it was. A switch is not a save: the form's draft is left alone.
export function VisibilitySwitch({
  playbookId,
  playbookName,
  visibility,
  onChanged,
}: VisibilitySwitchProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [privatePages, setPrivatePages] = useState<string | null>(null);

  const change = async (target: PlaybookVisibility, makePagesPublic: boolean) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const changed = await setPlaybookVisibility(playbookId, target, makePagesPublic);
      setPrivatePages(null);
      onChanged(changed.visibility);
    } catch (failure) {
      const refused = playbookFailure(failure);
      if (target === 'public' && !makePagesPublic && refused.error === 'private_pages') {
        setPrivatePages(refused.message);
      } else {
        setPrivatePages(null);
        setError(refused.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const choose = (target: PlaybookVisibility) => {
    if (target !== visibility) void change(target, false);
  };

  return (
    <fieldset
      data-testid={PLAYBOOK_EDITOR_TEST_IDS.visibilitySwitch}
      aria-label="Visibility"
      className="flex items-center gap-3"
    >
      <label className={OPTION}>
        <input
          type="radio"
          name="playbook-visibility"
          data-testid={PLAYBOOK_EDITOR_TEST_IDS.visibilityPrivate}
          checked={visibility === 'private'}
          disabled={busy}
          onChange={() => choose('private')}
        />
        Private
      </label>
      <label className={OPTION}>
        <input
          type="radio"
          name="playbook-visibility"
          data-testid={PLAYBOOK_EDITOR_TEST_IDS.visibilityPublic}
          checked={visibility === 'public'}
          disabled={busy}
          onChange={() => choose('public')}
        />
        Public
      </label>
      {error !== null && (
        <p
          role="alert"
          data-testid={PLAYBOOK_EDITOR_TEST_IDS.visibilityError}
          className="text-meta text-bad"
        >
          {error}
        </p>
      )}
      <VisibilityConfirmDialog
        open={privatePages !== null}
        title={`Make "${playbookName}" public?`}
        lines={privatePages === null ? [] : [privatePages]}
        confirmLabel="Make both public"
        busy={busy}
        onConfirm={() => void change('public', true)}
        onCancel={() => setPrivatePages(null)}
      />
    </fieldset>
  );
}
