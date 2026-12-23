import { useState } from 'react';
import { joinNames } from '../files/fileWords';
import { VisibilityConfirmDialog } from '../VisibilityConfirmDialog';
import { getPage, pageFailure, setPageVisibility } from '../api';
import type {
  PageEditorView,
  PageFileView,
  PageUsedIn,
  PageVisibility,
  PageVisibilityView,
} from '../types';
import { PAGE_EDITOR_TEST_IDS } from './testIds';

export type PageVisibilitySwitchProps = {
  view: PageEditorView;
  // The page as it is on the server after a change; the editor replaces its view with it.
  onChanged(next: PageEditorView): void;
  // Where the page is used, as the server has it when a change starts; the editor replaces only `usedIn` with it.
  onUsedInChanged(usedIn: PageUsedIn): void;
};

type Pending = {
  target: PageVisibility;
  answer: PageVisibilityView;
  usedIn: PageUsedIn;
  files: PageFileView[];
};

const plural = (names: string[]) => names.join(', ');

// Making a page public hands its files to everyone who can see it.
function filesNote(files: PageFileView[]) {
  if (files.length === 0) return null;
  const one = files.length === 1;
  return (
    <p className="text-meta text-ink">
      <b>
        It brings {files.length} {one ? 'file' : 'files'}:
      </b>{' '}
      {joinNames(files.map((file) => file.name))}. Other people can download {one ? 'it' : 'them'},
      and their agents may run {one ? 'it' : 'them'}. Check {one ? 'it' : 'them'} for passwords and
      keys first.
    </p>
  );
}

// The dialog for a change the server answered without writing it: Make public always asks (it names the server); Make
// private asks only when other people lose the page or the owner's public playbooks go private with it.
function dialogOf(view: PageEditorView, { target, answer, usedIn, files }: Pending) {
  if (target === 'public') {
    return {
      title: `Make "${view.name}" public?`,
      lines: [
        `Everyone signed in to ${view.server} can read it, use it in their playbooks and copy it. Only you can edit it.`,
        'Your later edits reach their playbooks on the next run.',
      ],
      note: filesNote(files),
      confirmLabel: 'Make public',
    };
  }
  const used = usedIn.yours.length + usedIn.others;
  const lines: string[] = [];
  if (answer.othersLosing > 0) {
    lines.push(
      `It's in ${used === 1 ? '1 playbook' : `${used} playbooks`}. ${answer.othersLosing} by other people lose it: the part shows as missing there, and their runs skip it.`,
    );
  }
  const names = answer.playbooksMadePrivate.map((playbook) => playbook.name);
  if (names.length > 0) {
    const one = names.length === 1;
    lines.push(
      `${plural(names)} ${one ? 'is' : 'are'} public, and a public playbook can't use a private page, so ${one ? 'it becomes' : 'they become'} private too.`,
    );
  }
  return {
    title: `Make "${view.name}" private?`,
    lines,
    note: null,
    confirmLabel: names.length > 0 ? 'Make both private' : 'Make private',
  };
}

const OPTION = 'flex items-start gap-2';

// The Private / Public switch of the owner's page. A change asks the server first (no `confirm`, nothing written) and shows
// the dialog from the answer, or applies at once when there is nothing to say. Confirming sends `confirm: true` and then
// re-reads the page. A switch is not a save: the form's draft is left alone. A refusal shows the server's sentence and the
// switch stays where it was.
export function PageVisibilitySwitch({
  view,
  onChanged,
  onUsedInChanged,
}: PageVisibilitySwitchProps) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const apply = async (target: PageVisibility) => {
    setBusy(true);
    try {
      await setPageVisibility(view.id, { visibility: target, confirm: true });
      onChanged(await getPage(view.id));
      setPending(null);
    } catch (failure) {
      setPending(null);
      setError(pageFailure(failure).message);
    } finally {
      setBusy(false);
    }
  };

  const choose = async (target: PageVisibility) => {
    if (target === view.visibility || busy) return;
    setError(null);
    setBusy(true);
    let answer: PageVisibilityView;
    let usedIn: PageUsedIn;
    let files: PageFileView[];
    try {
      // The dry run and a fresh read together: the dialog counts from the page as it is now, not as the editor opened.
      [answer, { usedIn, files }] = await Promise.all([
        setPageVisibility(view.id, { visibility: target, confirm: false }),
        getPage(view.id),
      ]);
    } catch (failure) {
      setBusy(false);
      setError(pageFailure(failure).message);
      return;
    }
    setBusy(false);
    onUsedInChanged(usedIn);
    const ask = { target, answer, usedIn, files };
    if (target === 'private' && dialogOf(view, ask).lines.length === 0) {
      await apply(target);
    } else {
      setPending(ask);
    }
  };

  const dialog = pending === null ? null : dialogOf(view, pending);

  return (
    <fieldset data-testid={PAGE_EDITOR_TEST_IDS.visibilitySwitch} className="grid gap-2">
      <legend className="text-xs font-semibold tracking-wider text-ink-muted uppercase">
        Visibility
      </legend>
      <label className={OPTION}>
        <input
          type="radio"
          name="page-visibility"
          data-testid={PAGE_EDITOR_TEST_IDS.visibilityPrivate}
          checked={view.visibility === 'private'}
          disabled={busy}
          onChange={() => void choose('private')}
        />
        <span>
          <b className="text-ink">Private</b>
          <span className="block text-meta text-ink-muted">
            Only you. You can use it in your own playbooks.
          </span>
        </span>
      </label>
      <label className={OPTION}>
        <input
          type="radio"
          name="page-visibility"
          data-testid={PAGE_EDITOR_TEST_IDS.visibilityPublic}
          checked={view.visibility === 'public'}
          disabled={busy}
          onChange={() => void choose('public')}
        />
        <span>
          <b className="text-ink">Public</b>
          <span className="block text-meta text-ink-muted">
            Everyone signed in to {view.server} can read it, use it in their playbooks and copy it.
            Only you can edit it.
          </span>
        </span>
      </label>
      {error !== null && (
        <p
          role="alert"
          data-testid={PAGE_EDITOR_TEST_IDS.visibilityError}
          className="text-meta text-bad"
        >
          {error}
        </p>
      )}
      <VisibilityConfirmDialog
        open={pending !== null && dialog !== null}
        title={dialog?.title ?? ''}
        lines={dialog?.lines ?? []}
        note={dialog?.note}
        confirmLabel={dialog?.confirmLabel ?? ''}
        busy={busy}
        onConfirm={() => pending !== null && void apply(pending.target)}
        onCancel={() => setPending(null)}
      />
    </fieldset>
  );
}
