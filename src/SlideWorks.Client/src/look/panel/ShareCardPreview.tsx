import { useState } from 'react';
import type { DeckPageView } from '../../api/types';
import { SECTION_LABEL } from './sectionLabel';

// The deck's share card as link previews see it (GET /api/cards/{id}.png). The
// query changes with the deck's revision and sharing, so the browser fetches
// the card again whenever either changes.
export function ShareCardPreview({ deck }: { deck: DeckPageView }) {
  const src = `/api/cards/${encodeURIComponent(deck.id)}.png?v=${deck.revision}-${deck.sharing.level}`;
  // Kept with the address it is about, so a new card starts as loading again.
  const [result, setResult] = useState<{ src: string; loaded: boolean }>();
  const loaded = result?.src === src ? result.loaded : undefined;
  return (
    <div className="grid gap-1">
      <span className={SECTION_LABEL}>Share card</span>
      <div className="relative aspect-[1200/630] overflow-hidden rounded border border-edge bg-panel-2">
        {loaded !== true && (
          <span
            role="status"
            data-testid="look-card-placeholder"
            className="absolute inset-0 grid place-items-center px-2 text-center text-meta text-ink-muted"
          >
            {loaded === false ? "Couldn't load the share card." : 'Loading…'}
          </span>
        )}
        <img
          key={src}
          data-testid="look-card"
          src={src}
          alt="Share card"
          width={1200}
          height={630}
          className={`relative h-full w-full ${loaded === true ? '' : 'opacity-0'}`}
          onLoad={() => setResult({ src, loaded: true })}
          onError={() => setResult({ src, loaded: false })}
        />
      </div>
      <span data-testid="look-card-note" className="text-meta text-ink-muted">
        {deck.sharing.level === 'link'
          ? 'Redrawn when the title, template or palette changes.'
          : 'Link previews stay generic until the deck is shared by link.'}
      </span>
    </div>
  );
}
