import { Link } from 'react-router-dom';

type DeckTitleCellProps = { title: string; subtitle: string | null; to: string };

// The deck's title, linked, with its subtitle underneath.
export function DeckTitleCell({ title, subtitle, to }: DeckTitleCellProps) {
  return (
    <td className="card-title px-3 py-2">
      <Link
        to={to}
        data-testid="deck-title"
        className="line-clamp-2 font-semibold text-ink no-underline hover:text-accent"
      >
        {title}
      </Link>
      {subtitle && <small className="line-clamp-2 text-xs text-ink-faint">{subtitle}</small>}
    </td>
  );
}
