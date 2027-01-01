import { Fragment } from 'react';
import type { BackupRunView } from '../../api/types';
import { LedgerHead } from '../../pages/decks/LedgerHead';
import { PinnedTable } from '../PinnedTable';
import { ADMIN_BACKUPS_TEST_IDS as IDS } from './testIds';

const COLUMNS = [
  { label: 'Started' },
  { label: 'Result' },
  { label: 'Took' },
  { label: 'Size' },
  { label: 'Files' },
  { label: 'Passphrase' },
];

const RESULTS: Record<BackupRunView['result'], string> = {
  running: 'Running',
  done: 'Done',
  failed: 'Failed',
};

const CELL = 'border-t border-edge px-3 py-2 align-top';

const startedBy = (run: BackupRunView) => (run.scheduled ? 'Scheduled' : (run.by ?? 'An admin'));

// The newest backups, as the server sends them. A run with a message has it in a row of its own.
export function RecentBackups({ runs }: { runs: BackupRunView[] }) {
  return (
    <div className="panel grid grid-cols-1 gap-3 p-4">
      <h3 className="text-sm font-bold text-ink">Recent backups</h3>
      <PinnedTable
        label="Recent backups"
        className="rounded-md border border-edge [--pinned-head:var(--color-panel-2)]"
      >
        <table data-testid={IDS.runs} className="w-full min-w-[37rem] border-collapse text-meta">
          <caption className="sr-only">Recent backups</caption>
          <LedgerHead columns={COLUMNS} />
          <tbody>
            {runs.map((run, index) => (
              <Fragment key={index}>
                <tr data-testid={IDS.run} className={run.deleted ? 'text-ink-faint' : undefined}>
                  <td className={`${CELL} whitespace-nowrap`}>
                    {run.at}
                    <span
                      className={`block text-xs ${run.deleted ? 'text-ink-faint' : 'text-ink-muted'}`}
                    >
                      {startedBy(run)}
                    </span>
                  </td>
                  <td className={`${CELL} ${run.result === 'failed' ? 'text-bad' : ''}`}>
                    {RESULTS[run.result]}
                    {run.deleted && ', deleted since'}
                  </td>
                  <td className={CELL}>{run.took}</td>
                  <td className={CELL}>{run.size}</td>
                  <td className={CELL}>{run.files}</td>
                  <td className={CELL}>{run.passphrase}</td>
                </tr>
                {run.message !== null && (
                  <tr>
                    <td
                      colSpan={COLUMNS.length}
                      data-testid={IDS.runMessage}
                      className="px-3 pb-2 wrap-anywhere whitespace-pre-line text-ink-muted"
                    >
                      {run.message}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </PinnedTable>
    </div>
  );
}
