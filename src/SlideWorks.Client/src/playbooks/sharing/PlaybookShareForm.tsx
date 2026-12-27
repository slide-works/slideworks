import { useEffect, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { ApiError } from '../../api/client';
import type { ItemSharingUpdate, ItemSharingView, ItemVisibility } from '../../api/types';
import { CopyLinkRow } from '../../components/sharing/CopyLinkRow';
import { LevelOption } from '../../components/sharing/LevelOption';
import { ShareList, type ShareListValue } from '../../components/sharing/ShareList';
import { Refusal } from '../../components/sharing/Refusal';
import {
  hasOthers,
  isShareListError,
  refusalWords,
  shareListRequest,
} from '../../components/sharing/shareListRequest';
import { putSharing } from '../api';
import { pinFoot } from './pinFoot';
import { VisibilityConfirmDialog } from '../pages/VisibilityConfirmDialog';
import { EveryoneChoice } from './EveryoneChoice';
import { privatePagesNote } from './privatePagesNote';
import { ShareDialogFrame } from './ShareDialogFrame';
import { PLAYBOOK_SHARE_TEST_IDS } from './testIds';

type PlaybookShareFormProps = {
  playbookId: string;
  playbookName: string;
  view: ItemSharingView;
  onClose(): void;
  onSaved(sharing: ItemSharingView): void;
};

// A refusal in the pinned foot takes at most this much of the screen, so very large text leaves the form in reach.
const FOOT_REFUSAL = 'max-h-[35dvh] w-full overflow-y-auto';

function levels(view: ItemSharingView, others: boolean) {
  const teams = view.directory !== null;
  return [
    {
      level: 'private' as const,
      title: 'Private',
      hint: `Only you, and agents signed in as you.${others ? ` ${teams ? 'People and teams' : 'People'} below can't open it until you switch back.` : ''}`,
    },
    {
      level: 'public' as const,
      title: 'Public',
      hint: `Everyone signed in to ${view.server} can find it, run it and duplicate it.`,
    },
    {
      level: 'named' as const,
      title: teams ? 'Only people and teams below' : 'Only people below',
      hint: teams ? 'They sign in with their own email.' : 'They sign in with these emails.',
    },
  ];
}

// The loaded dialog. Save PUTs what it shows; a Public one that would use private pages is refused, and the refusal
// opens "Make both public". A refusal leaves the dialog as it was.
export function PlaybookShareForm({
  playbookId,
  playbookName,
  view,
  onClose,
  onSaved,
}: PlaybookShareFormProps) {
  const [level, setLevel] = useState<ItemVisibility>(view.level);
  const [everyone, setEveryone] = useState(view.everyone ?? 'read');
  const [list, setList] = useState<ShareListValue>(() => ({
    people: view.people.map((person) => ({ ...person, isNew: false })),
    teams: view.teams.map((team) => ({ ...team, isNew: false })),
    typed: '',
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; limited: boolean } | null>(null);
  // The server's private_pages sentence while "Make both public" is asked.
  const [privatePages, setPrivatePages] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ target: 'input' | 'save' } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);

  // The people field and the words under it, a hint or a reason, in the middle of what the pinned buttons leave.
  const showField = () => {
    inputRef.current?.focus();
    inputRef.current?.scrollIntoView({ block: 'center' });
  };

  // A refusal in the foot is about what was sent: it goes once that changes, and gives the form its room back.
  const clearFootRefusal = () => {
    if (error !== null && !isShareListError(error.message)) setError(null);
  };

  // Save is disabled while the call runs, so focus is put back once it is enabled again.
  useEffect(() => {
    if (!focus) return;
    if (focus.target === 'input') showField();
    else saveRef.current?.focus();
  }, [focus]);

  const save = async (makePagesPublic: boolean) => {
    const listed = shareListRequest(list, view.owner.email);
    if (!listed) {
      showField();
      return;
    }
    // With no team before or after, teams are left out: the server then keeps any added meanwhile.
    const hasTeams = view.teams.length > 0 || listed.teams.length > 0;
    const update: ItemSharingUpdate = {
      level,
      // Only shown, so only sent, under Public.
      ...(level === 'public' && { everyone }),
      people: listed.people,
      ...(hasTeams && { teams: listed.teams }),
      ...(makePagesPublic && { makePagesPublic }),
    };
    setSaving(true);
    setError(null);
    try {
      const saved = await putSharing(playbookId, update);
      // The confirmation closes first: while it is open the page behind it, Share included, can't take focus back.
      flushSync(() => setPrivatePages(null));
      onSaved(saved.sharing);
      onClose();
    } catch (cause) {
      setSaving(false);
      setPrivatePages(null);
      if (!(cause instanceof ApiError)) {
        setError({ message: "Can't reach SlideWorks.", limited: false });
        setFocus({ target: 'save' });
        return;
      }
      const message = cause.detail ?? cause.message;
      if (cause.code === 'private_pages' && !makePagesPublic) {
        setPrivatePages(message);
        return;
      }
      setError({ message, limited: cause.status === 429 });
      setFocus({ target: isShareListError(message) ? 'input' : 'save' });
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save(false);
  };

  const listError = error !== null && isShareListError(error.message) ? error.message : null;
  const levelError = error !== null && !error.limited && listError === null ? error.message : null;
  const listed = hasOthers(list, view.owner.email);

  return (
    <>
      <ShareDialogFrame
        onClose={() => {
          if (!saving) onClose();
        }}
      >
        <form onSubmit={submit}>
          <fieldset className="grid gap-2 px-[18px] pt-2.5 pb-3">
            <legend className="sr-only">Who can open it</legend>
            {levels(view, listed).map((option) => (
              <LevelOption
                key={option.level}
                {...option}
                checked={level === option.level}
                autoFocus={view.level === option.level}
                onPick={(next) => {
                  setLevel(next);
                  clearFootRefusal();
                }}
              >
                {option.level === 'public' && (
                  <EveryoneChoice
                    value={everyone}
                    onChange={(next) => {
                      setEveryone(next);
                      clearFootRefusal();
                    }}
                  />
                )}
              </LevelOption>
            ))}
          </fieldset>

          <ShareList
            noun="playbook"
            owner={view.owner}
            directory={view.directory}
            paused={level === 'private'}
            value={list}
            onChange={(next) => {
              setList(next);
              clearFootRefusal();
            }}
            error={listError}
            inputRef={inputRef}
          />

          {level === 'named' && listed && view.privatePages.length > 0 && (
            <p
              data-testid={PLAYBOOK_SHARE_TEST_IDS.privateNote}
              className="mx-[18px] mb-3 rounded-md bg-accent-soft px-3 py-2 text-[12.5px] wrap-anywhere text-ink"
            >
              {privatePagesNote(view.privatePages)}
            </p>
          )}

          <p
            data-testid={PLAYBOOK_SHARE_TEST_IDS.agentsNote}
            className="mx-[18px] mb-3 rounded-md bg-violet-50 px-3 py-2 text-[12.5px] text-violet-800"
          >
            People with Can edit can use their own agents on this playbook.
          </p>

          <CopyLinkRow link={view.link} />

          <footer
            ref={pinFoot}
            className="dialog-foot flex flex-wrap items-center justify-end gap-2 px-[18px]"
          >
            {levelError && (
              <Refusal className={FOOT_REFUSAL}>
                <b>Not shared.</b>
                <p role="alert" data-testid={PLAYBOOK_SHARE_TEST_IDS.error}>
                  {refusalWords(levelError)}
                </p>
              </Refusal>
            )}
            {error?.limited && (
              <Refusal
                role="alert"
                data-testid={PLAYBOOK_SHARE_TEST_IDS.limitError}
                className={FOOT_REFUSAL}
              >
                <b>Not shared.</b>
                <span>{error.message}</span>
                <span>Nothing was saved and no emails went out.</span>
              </Refusal>
            )}
            <button
              type="button"
              data-testid={PLAYBOOK_SHARE_TEST_IDS.cancel}
              className="btn-ghost"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              ref={saveRef}
              data-testid={PLAYBOOK_SHARE_TEST_IDS.save}
              className="btn-primary py-1.5"
              disabled={saving}
            >
              Save
            </button>
          </footer>
        </form>
      </ShareDialogFrame>
      {/* Beside the share dialog, not inside it: its Esc and Tab would reach the outer dialog. */}
      <VisibilityConfirmDialog
        open={privatePages !== null}
        title={`Make "${playbookName}" public?`}
        lines={privatePages === null ? [] : [privatePages]}
        confirmLabel="Make both public"
        busy={saving}
        onConfirm={() => void save(true)}
        onCancel={() => {
          setPrivatePages(null);
          setFocus({ target: 'save' });
        }}
      />
    </>
  );
}
