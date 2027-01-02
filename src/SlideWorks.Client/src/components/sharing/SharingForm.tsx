import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, api } from '../../api/client';
import type { SharingLevel, SharingPeopleRequest, SharingView } from '../../api/types';
import { countUse } from '../../usage/usage';
import { CopyLinkRow } from './CopyLinkRow';
import { FamilyNote } from './FamilyNote';
import { LevelOption } from './LevelOption';
import { ShareList, type ShareListValue } from './ShareList';
import { Refusal } from './Refusal';
import {
  hasOthers,
  isShareListError,
  refusalWords,
  shareListRequest,
  sharesMore,
} from './shareListRequest';

// The three levels, worded for a list of people, or of people and teams. When the deck is also open through its parent,
// Private and Named say so.
function levelsFor(
  withTeams: boolean,
  others: boolean,
  inside: boolean,
): { level: SharingLevel; title: string; hint: string }[] {
  const below = withTeams ? 'People and teams below' : 'People below';
  return [
    {
      level: 'private',
      title: 'Private',
      hint: inside
        ? 'Only you, and whoever can open the deck it is inside'
        : `Only you, and agents signed in as you.${others ? ` ${below} can't open it until you switch back.` : ''}`,
    },
    {
      level: 'link',
      title: 'Anyone with the link',
      hint: `Anyone can view and present.${others ? ` ${below} with Can edit can still edit.` : ''}`,
    },
    {
      level: 'named',
      title: withTeams ? 'Only people and teams below' : 'Only people below',
      hint: inside
        ? `Only ${withTeams ? 'people and teams' : 'people'} below, and whoever can open the deck it is inside`
        : withTeams
          ? 'They sign in with their own email.'
          : 'They sign in with these emails.',
    },
  ];
}

const LIMIT_NOTE =
  'Someone added to several of your decks counts once. Nothing was saved and no emails went out.';

// A refusal in the pinned foot takes at most this much of the screen, so very large text leaves the form in reach.
const FOOT_REFUSAL = 'max-h-[35dvh] w-full overflow-y-auto';

type SharingFormProps = {
  deckId: string;
  view: SharingView;
  onCancel(): void;
  onSaved(view: SharingView): void;
};

// The loaded dialog: the three levels, the share list, the agents note, the link and Save. Save PUTs
// { level, people, teams }, adding a full email still typed; a partial one stops Save. A 400 about the list shows under
// the people field; any other refusal, the 429's server text included, shows by Save. Either way nothing moves and focus
// goes back to a control.
export function SharingForm({ deckId, view, onCancel, onSaved }: SharingFormProps) {
  const [level, setLevel] = useState(view.level);
  const [list, setList] = useState<ShareListValue>(() => ({
    people: view.people.map((person) => ({ ...person, isNew: false })),
    teams: view.teams.map((team) => ({ ...team, isNew: false })),
    typed: '',
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [limited, setLimited] = useState(false);
  const [failure, setFailure] = useState<{ target: 'input' | 'save' } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);

  // The buttons are pinned over the foot of the dialog, which scrolls: its scroll padding keeps what gets focus, or is
  // scrolled to, clear of them. Measured, as a refusal makes the foot taller.
  const footRef = useCallback((foot: HTMLElement) => {
    const dialog = foot.closest('dialog')!;
    const observer = new ResizeObserver(() => {
      dialog.style.scrollPaddingBottom = `${foot.offsetHeight + 8}px`;
    });
    observer.observe(foot);
    return () => {
      observer.disconnect();
      dialog.style.scrollPaddingBottom = '';
    };
  }, []);

  // The people field and the words under it, a hint or a reason, in the middle of what the buttons leave.
  const showField = () => {
    inputRef.current?.focus();
    inputRef.current?.scrollIntoView({ block: 'center' });
  };

  // A refusal in the foot is about what was sent: it goes once that changes, and gives the form its room back.
  const clearFootRefusal = () => {
    if (error === null || isShareListError(error)) return;
    setError(null);
    setLimited(false);
  };

  // Save is disabled while the call runs, so after a failure focus is put back once it is enabled again.
  useEffect(() => {
    if (!failure) return;
    if (failure.target === 'input') showField();
    else saveRef.current?.focus();
  }, [failure]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const listed = shareListRequest(list, view.owner.email);
    if (!listed) {
      showField();
      return;
    }
    // With no team before or after, teams are left out: the server then keeps any added meanwhile.
    const hasTeams = view.teams.length > 0 || listed.teams.length > 0;
    const request: SharingPeopleRequest = {
      level,
      people: listed.people,
      ...(hasTeams && { teams: listed.teams }),
    };
    setSaving(true);
    setError(null);
    setLimited(false);
    try {
      const saved = await api.put<SharingView>(
        `/api/decks/${encodeURIComponent(deckId)}/sharing`,
        request,
      );
      if (sharesMore(view, saved)) countUse('deck.shared', { with: saved.level });
      onSaved(saved);
    } catch (cause) {
      setSaving(false);
      // Nothing moves on a failure: the typed email stays in the field and the list is as it was.
      let target: 'input' | 'save' = 'save';
      if (cause instanceof ApiError) {
        setError(cause.message);
        setLimited(cause.status === 429);
        if (isShareListError(cause.message)) target = 'input';
      } else {
        setError("Can't reach SlideWorks.");
      }
      setFailure({ target });
    }
  };

  const listError = error !== null && isShareListError(error) ? error : null;
  const levelError = error !== null && listError === null && !limited ? error : null;

  return (
    <form onSubmit={save}>
      <fieldset className="grid gap-2 px-[18px] pt-2.5 pb-3">
        <legend className="sr-only">Who can open it</legend>
        {levelsFor(
          view.directory !== null || list.teams.length > 0,
          hasOthers(list, view.owner.email),
          view.inside !== null,
        ).map((option) => (
          <LevelOption
            key={option.level}
            {...option}
            checked={level === option.level}
            autoFocus={view.level === option.level}
            onPick={(next) => {
              setLevel(next);
              clearFootRefusal();
            }}
          />
        ))}
      </fieldset>

      <FamilyNote decksInside={view.decksInside} inside={view.inside} />

      <ShareList
        noun="deck"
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

      <p
        data-testid="sharing-agents-note"
        className="mx-[18px] mb-3 rounded-md bg-violet-50 px-3 py-2 text-[12.5px] text-violet-800"
      >
        Agents signed in as you can change this too, with <code>set_sharing</code>. People with Can
        edit can use their own agents on this deck. Every change appears in the deck's activity list
        with the agent's name.
        {view.lastChange && (
          <>
            {' '}
            <span data-testid="sharing-last-change">
              <b>Last change:</b> {view.lastChange.actor}, {view.lastChange.atLabel}.
            </span>
          </>
        )}
      </p>

      <CopyLinkRow link={view.link} />

      <footer
        ref={footRef}
        className="dialog-foot flex flex-wrap items-center justify-end gap-2 px-[18px]"
      >
        {levelError && (
          <Refusal className={FOOT_REFUSAL}>
            <b>Not shared.</b>
            <p role="alert" data-testid="sharing-error">
              {refusalWords(levelError)}
            </p>
          </Refusal>
        )}
        {limited && error && (
          <Refusal role="alert" data-testid="sharing-limit-error" className={FOOT_REFUSAL}>
            <b>Not shared.</b>
            <span data-testid="sharing-limit-message">{error}</span>
            <span>{LIMIT_NOTE}</span>
          </Refusal>
        )}
        <button type="button" data-testid="sharing-cancel" className="btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button
          type="submit"
          data-testid="sharing-save"
          className="btn-primary py-1.5"
          disabled={saving}
          ref={saveRef}
        >
          Save
        </button>
      </footer>
    </form>
  );
}
