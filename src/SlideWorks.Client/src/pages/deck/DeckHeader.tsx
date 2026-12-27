import type { DeckPageView } from '../../api/types';
import { Avatar } from '../../components/Avatar';
import { TalkLength } from '../../presentation/TalkLength';
import { SHARING_TONE } from '../decks/sharingTone';
import { DeleteDeckButton } from './DeleteDeckButton';
import { PresentMenu } from './PresentMenu';
import { AccessPill } from './AccessPill';
import { sharingLabel } from './sharingLabel';

type DeckHeaderProps = {
  view: DeckPageView;
  onShare(): void;
  onDeleted(): void;
  reread(): Promise<void>;
  onDeleteClosed(): void;
  onTalkLengthSaved(): void;
};

// The deck's title row: slide count, who can open it, the controls later
// Features bring, Share and Present.
export function DeckHeader({
  view,
  onShare,
  onDeleted,
  reread,
  onDeleteClosed,
  onTalkLengthSaved,
}: DeckHeaderProps) {
  const count = view.slides.length;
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
      <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
        {view.isOwner && (
          <button type="button" data-testid="deck-share" className="btn-ghost" onClick={onShare}>
            Share
          </button>
        )}
        {view.isOwner && (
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
        )}
        {view.canEdit && (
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
        )}
        <PresentMenu view={view} />
      </div>
    </div>
  );
}
