import { Fragment, useEffect, useState } from 'react';
import type { DeckPageView } from '../../api/types';
import { Avatar } from '../../components/Avatar';
import { FilesButton } from '../../deckFiles/FilesButton';
import { TalkLength } from '../../presentation/TalkLength';
import { SHARING_TONE } from '../decks/sharingTone';
import { ResultsLink } from '../results/ResultsLink';
import { DeleteDeckButton } from './DeleteDeckButton';
import { PresentMenu } from './PresentMenu';
import { AccessPill } from './AccessPill';
import { sharingLabel } from './sharingLabel';

type DeckHeaderProps = {
  view: DeckPageView;
  // Goes up when a talk may have ended.
  talkChanges: number;
  onShare(): void;
  onDeleted(): void;
  reread(): Promise<void>;
  onDeleteClosed(): void;
  onTalkLengthSaved(): void;
};

// Below Tailwind's sm: the buttons are in another order.
const STACKED = '(width < 40rem)';

// Follows the screen's width, but waits while a dialog is open: moving its button would move the dialog with it, which
// takes it out of the top layer.
function useStacked() {
  const [stacked, setStacked] = useState(() => window.matchMedia(STACKED).matches);
  useEffect(() => {
    const query = window.matchMedia(STACKED);
    const apply = () => {
      const dialog = document.querySelector('dialog:modal');
      if (dialog) dialog.addEventListener('close', apply, { once: true });
      else setStacked(query.matches);
    };
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, []);
  return stacked;
}

// The deck's title row: slide count, who can open it, the controls later
// Features bring, Share and Present.
export function DeckHeader({
  view,
  talkChanges,
  onShare,
  onDeleted,
  reread,
  onDeleteClosed,
  onTalkLengthSaved,
}: DeckHeaderProps) {
  const count = view.slides.length;
  const stacked = useStacked();
  // Only a person who can edit the deck asks for its results.
  const results = view.canEdit && (
    <ResultsLink key={`results-${view.id}`} deckId={view.id} talkChanges={talkChanges} />
  );
  const share = view.isOwner && (
    <button
      key="share"
      type="button"
      data-testid="deck-share"
      className="btn-ghost"
      onClick={onShare}
    >
      Share
    </button>
  );
  const files = view.canEdit && <FilesButton key="files" />;
  // Apart from Share when stacked, so a finger aiming for one can't hit the other.
  const remove = view.isOwner && (
    <div key="delete" className="flex max-sm:ml-auto">
      <DeleteDeckButton
        key={view.id}
        id={view.id}
        title={view.title}
        decksInside={view.decksInside}
        source={view}
        reread={reread}
        onDeleted={onDeleted}
        onClosed={onDeleteClosed}
      />
    </div>
  );
  const talk = view.canEdit && (
    <Fragment key="talk">
      <TalkLength
        deckId={view.id}
        minutes={view.talkMinutes}
        text={view.talkMinutes === null ? 'Set talk length' : `${view.talkMinutes} min talk`}
        name={
          view.talkMinutes === null
            ? 'Set talk length'
            : `Change the length of the ${view.talkMinutes} min talk`
        }
        className="btn-ghost"
        onSaved={onTalkLengthSaved}
      />
    </Fragment>
  );
  // Across the whole row when stacked. The link is inside PresentMenu's own boxes when there is a menu.
  const present = (
    <div
      key="present"
      className="flex max-sm:w-full max-sm:*:flex-1 max-sm:[&_[data-testid=deck-present]]:flex-1"
    >
      <PresentMenu view={view} />
    </div>
  );
  return (
    <div className="flex flex-wrap items-center gap-3">
      <h2
        data-testid="deck-title"
        className="min-w-0 text-xl font-bold tracking-tight wrap-anywhere text-ink"
      >
        {view.title}
      </h2>
      <span
        data-testid="deck-slide-count"
        className="rounded-full bg-panel-2 px-2 py-0.5 text-xs text-ink-muted"
      >
        {count} {count === 1 ? 'slide' : 'slides'}
      </span>
      <span
        data-testid="deck-sharing-level"
        className={`rounded-full px-2 py-0.5 text-xs font-medium ${SHARING_TONE[view.sharing.level]}`}
      >
        {sharingLabel(view.sharing)}
      </span>
      {view.access !== 'owner' && <AccessPill access={view.access} testId="deck-access" />}
      {!view.isOwner && (
        <span
          data-testid="deck-owner"
          className="inline-flex min-w-0 items-center gap-1.5 text-meta wrap-anywhere text-ink-muted"
        >
          <span aria-hidden className="inline-flex">
            <Avatar avatar={view.ownerAvatar} testId="deck-owner-avatar" />
          </span>
          {view.ownerName}'s deck
        </span>
      )}
      <div className="flex flex-wrap items-center gap-2 max-sm:w-full sm:ml-auto">
        {/* Stacked, Results is after the talk length: it arrives late, and would take Share's place under a finger. */}
        {stacked
          ? [present, files, share, talk, results, remove]
          : [results, files, share, remove, talk, present]}
      </div>
    </div>
  );
}
