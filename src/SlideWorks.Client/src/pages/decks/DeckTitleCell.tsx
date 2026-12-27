import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { hasLongWord } from './LedgerHead';

type DeckTitleCellProps = {
  title: string;
  subtitle: ReactNode;
  to: string;
  thumb: ReactNode;
  // The family toggle, or the space one takes, before the picture.
  toggle?: ReactNode;
  // A deck inside another one.
  indented?: boolean;
  // Pills and lines after the subtitle, on its line where there is room.
  notes?: ReactNode;
  // What else the subtitle says, to be broken if a word in it is too long for the column.
  owner?: string;
};

// The deck's picture, then its title, linked, with its subtitle underneath.
export function DeckTitleCell({
  title,
  subtitle,
  to,
  thumb,
  toggle,
  indented,
  notes,
  owner,
}: DeckTitleCellProps) {
  // Its column is narrowed no further than this, so the words stay readable.
  const long = hasLongWord(title, typeof subtitle === 'string' ? subtitle : null, owner ?? null);
  return (
    <td className={`card-title px-3 py-2 ${long ? 'list:wrap-anywhere' : ''}`}>
      {/* A deck inside starts past the toggle its parent has; a card's row is padded further in too. On a phone with
          large text the title goes under the picture rather than being squeezed to nothing beside it. */}
      <div
        className={`flex items-center gap-3 max-md:flex-wrap ${indented ? 'ml-9 border-l-2 border-edge-strong pl-3 max-list:ml-6' : ''}`}
      >
        {toggle}
        {thumb}
        <div className={`min-w-0 flex-1 max-md:basis-32 ${long ? 'list:min-w-28' : ''}`}>
          <Link
            to={to}
            draggable={false}
            data-testid="deck-title"
            className="line-clamp-2 font-semibold text-ink no-underline hover:text-accent pointer-coarse:min-h-11 pointer-coarse:content-center"
          >
            {title}
          </Link>
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            {subtitle && <small className="line-clamp-2 text-xs text-ink-faint">{subtitle}</small>}
            {notes}
          </div>
        </div>
      </div>
    </td>
  );
}
