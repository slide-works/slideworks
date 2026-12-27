import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

type DeckTitleCellProps = {
  title: string;
  subtitle: string | null;
  to: string;
  thumb: ReactNode;
};

// The deck's picture, then its title, linked, with its subtitle underneath.
export function DeckTitleCell({ title, subtitle, to, thumb }: DeckTitleCellProps) {
  return (
    <td className="card-title px-3 py-2">
      <div className="flex items-center gap-3">
        {thumb}
        <div className="min-w-0 flex-1">
          <Link
            to={to}
            data-testid="deck-title"
            className="line-clamp-2 font-semibold text-ink no-underline hover:text-accent"
          >
            {title}
          </Link>
          {subtitle && <small className="line-clamp-2 text-xs text-ink-faint">{subtitle}</small>}
        </div>
      </div>
    </td>
  );
}
