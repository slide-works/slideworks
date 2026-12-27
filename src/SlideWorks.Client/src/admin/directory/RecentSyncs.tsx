import { Fragment } from 'react';
import type { AdminDirectoryRun } from '../../api/types';
import { LedgerHead } from '../../pages/decks/LedgerHead';
import { PinnedTable } from '../PinnedTable';
import { ADMIN_DIRECTORY_TEST_IDS as IDS } from './testIds';

const COLUMNS = [
  { label: 'Sync' },
  { label: 'Result' },
  { label: 'Teams' },
  { label: 'People on teams' },
];

const RESULTS: Record<AdminDirectoryRun['result'], string> = {
  running: 'Running',
  synced: 'Synced',
  failed: 'Failed',
  refused: 'Refused',
};

const CELL = 'border-t border-edge px-3 py-2 align-top';

// The finished syncs, newest first as the server sends them. A run that didn't sync has its message in a row of its
// own, which may be the sync script's own words, so it is plain text that wraps. A narrow screen scrolls the panel, which
// then takes focus so the keyboard can scroll it too.
export function RecentSyncs({ runs }: { runs: AdminDirectoryRun[] }) {
  return (
    <PinnedTable
      label="Recent syncs"
      className="rounded-md border border-edge [--pinned-head:var(--color-panel-2)]"
    >
      <table data-testid={IDS.runs} className="w-full min-w-[34rem] border-collapse text-meta">
        <caption className="sr-only">Recent syncs</caption>
        <LedgerHead columns={COLUMNS} />
        <tbody>
          {runs.map((run, index) => (
            <Fragment key={index}>
              <tr data-testid={IDS.run}>
                <td className={`${CELL} whitespace-nowrap`}>{run.at}</td>
                <td className={CELL}>{RESULTS[run.result]}</td>
                <td className={CELL}>{run.teams}</td>
                <td className={CELL}>{run.people}</td>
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
  );
}
