import { useState } from 'react';
import type { ActivityRow } from '../../api/types';
import { Avatar } from '../../components/Avatar';
import { ModalDialog } from '../../components/sharing/ModalDialog';

type ActivityFeedProps = {
  rows: ActivityRow[];
};

// How many changes the side column shows before the rest go to the dialog.
const SHORT = 5;
// The most the server sends (DeckQueries.ACTIVITY_MAX): a full list of that length may have older changes behind it.
const MOST = 50;

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('');
}

// A key for each row that survives a re-read: rows have no id, and new rows
// arrive at the top, so a row is keyed by what it says plus how many identical
// rows come before it counting from the oldest. The time label is left out, as
// it changes on every re-read.
function rowKeys(rows: ActivityRow[]): string[] {
  const seen = new Map<string, number>();
  const oldestFirst = [...rows].reverse().map((row) => {
    const content = [row.actorKind, row.actor, row.via, row.tool ?? '', row.summary].join('|');
    const occurrence = (seen.get(content) ?? 0) + 1;
    seen.set(content, occurrence);
    return `${content}#${occurrence}`;
  });
  return oldestFirst.reverse();
}

// One change: "Claude added slide 16 · 2 min ago · via MCP". A person's own change (isMe, set by the server) reads
// "You", on an owner's or a writer's page alike; anyone else's reads by name. An agent keeps the AI tile.
function Row({ row }: { row: ActivityRow }) {
  return (
    <li data-testid="activity-row" className="flex gap-2.5 text-meta">
      <span aria-hidden className="shrink-0">
        {row.actorKind === 'agent' ? (
          <span className="grid h-7 w-7 place-items-center rounded-md bg-accent-soft text-[11px] font-semibold text-accent-dark">
            AI
          </span>
        ) : (
          <Avatar
            testId="activity-avatar"
            avatar={
              row.avatar ?? { initials: initials(row.actor), colour: 'slate', pictureUrl: null }
            }
          />
        )}
      </span>
      <span className="min-w-0 wrap-anywhere">
        <span className="text-ink">
          <b className="font-semibold">{row.isMe ? 'You' : row.actor}</b> {row.summary}
        </span>
        <span className="sr-only"> · </span>
        <span className="block text-xs text-ink-muted">
          {row.atLabel} · {row.via === 'mcp' ? 'via MCP' : 'in the browser'}
          {row.tool !== null && (
            <>
              {' '}
              <code className="font-mono">{row.tool}</code>
            </>
          )}
        </span>
      </span>
    </li>
  );
}

// The deck's change log, newest first: the latest few in the side column. When there are more, a click anywhere on the
// card opens them all in a dialog, which follows the page's re-reads while it is open.
export function ActivityFeed({ rows }: ActivityFeedProps) {
  const [open, setOpen] = useState(false);
  const keys = rowKeys(rows);
  const more = rows.length > SHORT;
  return (
    <section
      data-testid="deck-activity"
      className={`panel relative grid min-w-0 gap-3 p-4 ${more ? 'hover:border-accent' : ''}`}
    >
      <h3 className="text-xs font-semibold tracking-wide text-ink-muted uppercase">Activity</h3>
      {rows.length === 0 ? (
        <p className="text-meta text-ink-faint">Nothing yet.</p>
      ) : (
        <ul className="grid gap-3">
          {rows.slice(0, SHORT).map((row, index) => (
            <Row key={keys[index]} row={row} />
          ))}
        </ul>
      )}
      {more && (
        <button
          type="button"
          data-testid="activity-all"
          aria-haspopup="dialog"
          // The ::after stretches the button over the card.
          className="min-h-11 cursor-pointer justify-self-start text-meta font-medium text-accent after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-accent sm:min-h-0"
          onClick={() => setOpen(true)}
        >
          See all changes
        </button>
      )}
      {open && (
        <ModalDialog
          labelledBy="activity-dialog-title"
          describedBy="activity-dialog-about"
          testId="activity-dialog"
          onClose={() => setOpen(false)}
        >
          <div className="grid max-h-[80dvh] grid-cols-1 grid-rows-[auto_minmax(0,1fr)]">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-edge p-4">
              <div>
                <h3 id="activity-dialog-title" className="text-base font-bold text-ink">
                  Activity
                </h3>
                <p id="activity-dialog-about" className="text-xs text-ink-muted">
                  {rows.length >= MOST
                    ? `The latest ${MOST} changes, newest first.`
                    : 'Every change, newest first.'}
                </p>
              </div>
              <button
                type="button"
                data-testid="activity-dialog-close"
                className="btn-ghost"
                onClick={() => setOpen(false)}
              >
                Close
              </button>
            </div>
            {/* A tab stop, so the keyboard can scroll it. */}
            <ul
              data-testid="activity-dialog-list"
              tabIndex={0}
              aria-label="Changes"
              className="grid grid-cols-1 content-start gap-3 overflow-y-auto p-4"
            >
              {rows.map((row, index) => (
                <Row key={keys[index]} row={row} />
              ))}
            </ul>
          </div>
        </ModalDialog>
      )}
    </section>
  );
}
