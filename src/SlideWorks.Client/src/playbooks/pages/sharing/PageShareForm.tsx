import { useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import type { ItemSharingUpdate, ItemSharingView, ItemVisibility } from '../../../api/types';
import { CopyLinkRow } from '../../../components/sharing/CopyLinkRow';
import { LevelOption } from '../../../components/sharing/LevelOption';
import { ShareList, type ShareListValue } from '../../../components/sharing/ShareList';
import { Refusal } from '../../../components/sharing/Refusal';
import {
  hasOthers,
  isShareListError,
  refusalWords,
  shareListRequest,
} from '../../../components/sharing/shareListRequest';
import { pinFoot } from '../../sharing/pinFoot';
import { VisibilityConfirmDialog } from '../VisibilityConfirmDialog';
import { getPage, putSharing } from '../api';
import type { PageEditorView, PageUsedIn } from '../types';
import { confirmWords } from './confirmWords';
import { failureSentence } from './failureSentence';

// A refusal in the pinned foot takes at most this much of the screen, so very large text leaves the form in reach.
const FOOT_REFUSAL = 'max-h-[35dvh] w-full overflow-y-auto';

function levelsOf({ server, directory }: ItemSharingView, others: boolean) {
  const who = directory ? 'People and teams below' : 'People below';
  return [
    {
      level: 'private',
      title: 'Private',
      hint: `Only you, and agents signed in as you.${others ? ` ${who} can't open it until you switch back.` : ''}`,
    },
    {
      level: 'public',
      title: 'Public',
      hint: `Everyone signed in to ${server} can find it and use it.`,
    },
    {
      level: 'named',
      title: directory ? 'Only people and teams below' : 'Only people below',
      hint: directory ? 'They sign in with their own email.' : 'They sign in with these emails.',
    },
  ] satisfies { level: ItemVisibility; title: string; hint: string }[];
}

type Pending = { update: ItemSharingUpdate; words: ReturnType<typeof confirmWords> };

export type PageShareFormProps = {
  page: PageEditorView;
  sharing: ItemSharingView;
  // True while a save is on its way: the dialog then stays open.
  busyRef: RefObject<boolean>;
  onCancel(): void;
  // The change was written.
  onApplied(sharing: ItemSharingView): void;
  onUsedInChanged(usedIn: PageUsedIn): void;
};

// The loaded dialog: the three levels, the share list, the agents note, the link and Save. Save sends no `confirm` first:
// an answer of applied false wrote nothing, and the confirmation is built from it and a fresh read of the page. Nothing here
// touches the editor's draft.
export function PageShareForm({
  page,
  sharing,
  busyRef,
  onCancel,
  onApplied,
  onUsedInChanged,
}: PageShareFormProps) {
  const [level, setLevel] = useState(sharing.level);
  const [list, setList] = useState<ShareListValue>(() => ({
    people: sharing.people.map((person) => ({ ...person, isNew: false })),
    teams: sharing.teams.map((team) => ({ ...team, isNew: false })),
    typed: '',
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  // Where focus goes once the buttons are on again, after a refusal or a cancelled confirmation.
  const [refocus, setRefocus] = useState<{ target: 'input' | 'save' } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);

  // The people field and the words under it, a hint or a reason, in the middle of what the pinned buttons leave.
  const showField = () => {
    inputRef.current?.focus();
    inputRef.current?.scrollIntoView({ block: 'center' });
  };

  // A refusal in the foot is about what was sent: it goes once that changes, and gives the form its room back.
  const clearFootRefusal = () => {
    if (error !== null && !isShareListError(error)) setError(null);
  };

  useEffect(() => {
    if (!refocus) return;
    if (refocus.target === 'input') showField();
    else saveRef.current?.focus();
  }, [refocus]);

  const busy = (value: boolean) => {
    busyRef.current = value;
    setSaving(value);
  };

  const apply = async (update: ItemSharingUpdate) => {
    const result = await putSharing(page.id, { ...update, confirm: true });
    busyRef.current = false;
    onApplied(result.sharing);
  };

  const attempt = async (work: () => Promise<void>) => {
    setError(null);
    busy(true);
    try {
      await work();
    } catch (cause) {
      const message = failureSentence(cause);
      busy(false);
      setPending(null);
      setError(message);
      setRefocus({ target: isShareListError(message) ? 'input' : 'save' });
    }
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    const listed = shareListRequest(list, sharing.owner.email);
    if (!listed) {
      showField();
      return;
    }
    // With no team before or after, teams are left out: the server then keeps any added meanwhile.
    const hasTeams = sharing.teams.length > 0 || listed.teams.length > 0;
    const update: ItemSharingUpdate = {
      level,
      people: listed.people,
      ...(hasTeams && { teams: listed.teams }),
    };
    void attempt(async () => {
      const answer = await putSharing(page.id, update);
      if (answer.applied) {
        busyRef.current = false;
        onApplied(answer.sharing);
        return;
      }
      // Read now, so the confirmation counts from the page as it is, not as the editor opened.
      const { usedIn, files } = await getPage(page.id);
      onUsedInChanged(usedIn);
      const words = confirmWords({
        name: page.name,
        server: sharing.server,
        target: level,
        answer,
        usedIn,
        files,
        othersEdit: [...listed.people, ...listed.teams].some((entry) => entry.access === 'write'),
      });
      if (words.lines.length === 0) {
        await apply(update);
        return;
      }
      setPending({ update, words });
      busy(false);
    });
  };

  const listError = error !== null && isShareListError(error) ? error : null;

  return (
    <>
      <form onSubmit={save}>
        <fieldset className="grid gap-2 px-[18px] pt-2.5 pb-3">
          <legend className="sr-only">Who can open it</legend>
          {levelsOf(sharing, hasOthers(list, sharing.owner.email)).map((option) => (
            <LevelOption
              key={option.level}
              {...option}
              checked={level === option.level}
              autoFocus={sharing.level === option.level}
              onPick={(next) => {
                setLevel(next);
                clearFootRefusal();
              }}
            />
          ))}
        </fieldset>

        <ShareList
          noun="page"
          owner={sharing.owner}
          directory={sharing.directory}
          paused={level === 'private'}
          value={list}
          onChange={(next) => {
            setList(next);
            clearFootRefusal();
          }}
          error={listError}
          inputRef={inputRef}
        />

        <p
          data-testid="sharing-agents-note"
          className="mx-[18px] mb-3 rounded-md bg-violet-50 px-3 py-2 text-[12.5px] text-violet-800"
        >
          People with Can edit can use their own agents on this page.
        </p>

        <CopyLinkRow link={sharing.link} />

        <footer
          ref={pinFoot}
          className="dialog-foot flex flex-wrap items-center justify-end gap-2 px-[18px]"
        >
          {error !== null && listError === null && (
            <Refusal className={FOOT_REFUSAL}>
              <b>Not shared.</b>
              <p role="alert" data-testid="sharing-error">
                {refusalWords(error)}
              </p>
            </Refusal>
          )}
          <button
            type="button"
            data-testid="sharing-cancel"
            className="btn-ghost"
            disabled={saving}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            ref={saveRef}
            type="submit"
            data-testid="sharing-save"
            className="btn-primary py-1.5"
            disabled={saving}
          >
            Save
          </button>
        </footer>
      </form>
      <VisibilityConfirmDialog
        open={pending !== null}
        title={pending?.words.title ?? ''}
        lines={pending?.words.lines ?? []}
        note={pending?.words.note}
        confirmLabel={pending?.words.confirmLabel ?? ''}
        busy={saving}
        onConfirm={() => pending !== null && void attempt(() => apply(pending.update))}
        onCancel={() => {
          setPending(null);
          setRefocus({ target: 'save' });
        }}
      />
    </>
  );
}
