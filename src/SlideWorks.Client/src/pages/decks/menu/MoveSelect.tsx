import { useState, type ReactNode, type Ref } from 'react';

type MoveSelectProps = {
  ref?: Ref<HTMLSelectElement>;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  // Where the deck is now.
  current: string;
  busy: boolean;
  // The Move button's name, which says which deck.
  moveName(chosen: string): string;
  // Resolves false when the move failed: the select then goes back to where the deck is.
  move(chosen: string): void | Promise<boolean>;
  children: ReactNode;
};

// A select of places for a deck, with a Move button. Choosing alone moves nothing: an arrow key in a closed select
// changes its value, and a move can share the deck.
export function MoveSelect({ current, busy, moveName, move, ...select }: MoveSelectProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = picked ?? current;

  return (
    <>
      <select
        {...select}
        data-testid="move-select"
        className="field w-full min-w-0 max-md:min-h-11"
        value={chosen}
        disabled={busy}
        onChange={(event) => setPicked(event.target.value)}
      />
      {chosen !== current && (
        <button
          type="button"
          data-testid="move-confirm"
          className="btn-primary w-full max-md:min-h-11"
          aria-label={moveName(chosen)}
          disabled={busy}
          onClick={() => {
            void Promise.resolve(move(chosen)).then((moved) => {
              if (moved === false) setPicked(null);
            });
          }}
        >
          Move
        </button>
      )}
    </>
  );
}
