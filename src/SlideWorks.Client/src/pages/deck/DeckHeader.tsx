import type { DeckPageView } from '../../api/types';
import { TalkLength } from '../../presentation/TalkLength';
import { DeleteDeckButton } from './DeleteDeckButton';
import { LaterButton } from './LaterButton';
import { PresentMenu } from './PresentMenu';
import { accessLabel } from './accessLabel';
import { sharingLabel } from './sharingLabel';

type DeckHeaderProps = {
  view: DeckPageView;
  onShare(): void;
  onDeleted(): void;
  onTalkLengthSaved(): void;
};

// The deck's title row: slide count, who can open it, the controls later
// Features bring, Share and Present.
export function DeckHeader({ view, onShare, onDeleted, onTalkLengthSaved }: DeckHeaderProps) {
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
        className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-dark"
      >
        {sharingLabel(view.sharing)}
      </span>
      {view.access !== 'owner' && (
        <span
          data-testid="deck-access"
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
            view.access === 'write' ? 'bg-ok-soft text-ok' : 'bg-panel-2 text-ink'
          }`}
        >
          {accessLabel(view.access)}
        </span>
      )}
      <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
        <LaterButton label="Check slides" feature="SW-3" />
        {view.isOwner && (
          <button type="button" data-testid="deck-share" className="btn-ghost" onClick={onShare}>
            Share
          </button>
        )}
        {view.isOwner && (
          <DeleteDeckButton key={view.id} id={view.id} title={view.title} onDeleted={onDeleted} />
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
