import type { AdminDirectoryView } from '../../api/types';
import { RecentSyncs } from './RecentSyncs';
import { ADMIN_DIRECTORY_TEST_IDS as IDS } from './testIds';

const NUMBER = new Intl.NumberFormat('en-US');

const count = (value: number, one: string, many: string) =>
  `${NUMBER.format(value)} ${value === 1 ? one : many}`;

const PILL = 'rounded-full px-2 py-0.5 text-xs font-medium';

const STATUS: Partial<Record<AdminDirectoryView['state'], { label: string; tone: string }>> = {
  ok: { label: 'Up to date', tone: 'bg-ok-soft text-ok' },
  failed: { label: 'Last sync failed', tone: 'bg-bad-soft text-bad' },
};

// The line under the title. Every time in it is the server's wording.
function summary({ state, lastSynced, nextSync }: AdminDirectoryView) {
  return [
    state === 'waiting' && 'Not synced yet.',
    state === 'running' && 'Syncing now.',
    lastSynced !== null && `Last synced ${lastSynced}.`,
    state !== 'running' && nextSync !== null && `Next sync ${nextSync}.`,
    state === 'failed' && 'Until one works, SlideWorks uses the teams it already has.',
  ]
    .filter(Boolean)
    .join(' ');
}

// Design section 04: how the directory stands, and its recent syncs. Nothing here changes anything.
export function DirectoryCard({ view }: { view: AdminDirectoryView }) {
  if (view.state === 'off') {
    return (
      <div data-testid={IDS.off} className="panel grid gap-2 p-4">
        <h2 className="text-lg font-bold tracking-tight text-ink">No team directory</h2>
        <p className="text-meta text-ink-muted">
          People can share by email. To share with teams as well, set{' '}
          <code className="font-mono wrap-anywhere">SLIDEWORKS_DIRECTORY_PORT</code> and add a sync
          script. The self-hosting guide explains how.
        </p>
      </div>
    );
  }

  const status = STATUS[view.state];
  return (
    <div data-testid={IDS.card} className="panel grid grid-cols-1 gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold tracking-tight wrap-anywhere text-ink">{view.name}</h2>
        {status && (
          <span data-testid={IDS.status} className={`${PILL} ${status.tone}`}>
            {status.label}
          </span>
        )}
        {view.state !== 'waiting' && (
          <span data-testid={IDS.counts} className="text-meta text-ink-muted">
            {count(view.teams, 'team', 'teams')}, {count(view.people, 'person', 'people')}
          </span>
        )}
      </div>
      {view.state === 'failed' && view.problem !== null && (
        <p
          role="alert"
          data-testid={IDS.problem}
          className="rounded-md bg-warn-soft px-3 py-2 text-meta wrap-anywhere whitespace-pre-line text-warn"
        >
          {view.problem}
        </p>
      )}
      <p data-testid={IDS.summary} className="text-meta text-ink-muted">
        {summary(view)}
      </p>
      {view.runs.length > 0 && <RecentSyncs runs={view.runs} />}
    </div>
  );
}
