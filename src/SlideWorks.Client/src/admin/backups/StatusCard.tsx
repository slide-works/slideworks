import { useId } from 'react';
import type { AdminBackupsView } from '../../api/types';
import { ADMIN_BACKUPS_TEST_IDS as IDS } from './testIds';

const PILLS: Record<AdminBackupsView['state'], { label: string; tone: string }> = {
  ok: { label: 'Healthy', tone: 'pill-ok' },
  running: { label: 'Backing up', tone: 'pill-accent' },
  failing: { label: 'Last backup failed', tone: 'pill-bad' },
  overdue: { label: 'Overdue', tone: 'pill-warn' },
  neverRun: { label: 'No backups yet', tone: 'pill-neutral' },
  notSetUp: { label: 'Not set up', tone: 'pill-neutral' },
  locked: { label: 'Secrets needed', tone: 'pill-bad' },
};

// How backups stand, in the server's sentences, and the button that starts one. On a phone the button goes under the
// sentence.
export function StatusCard({
  view,
  starting,
  error,
  unsaved,
  saving,
  onRunNow,
}: {
  view: AdminBackupsView;
  starting: boolean;
  error: string | null;
  unsaved: boolean;
  saving: boolean;
  onRunNow(): void;
}) {
  const pill = PILLS[view.state];
  const off = !view.canRun || starting || saving;
  // A run never takes what is typed and not yet saved.
  const usesSaved = unsaved && view.canRun;
  const noteId = useId();
  return (
    <div data-testid={IDS.card} className="panel flex flex-wrap items-center gap-2 p-4 text-meta">
      <h2 className="text-lg font-bold tracking-tight text-ink">Backups</h2>
      <span role="status">
        <span data-testid={IDS.pill} className={`pill ${pill.tone}`}>
          {pill.label}
        </span>
      </span>
      <span className="grow max-sm:hidden" />
      <div className="flex flex-wrap items-center gap-2 max-sm:order-1 max-sm:basis-full">
        {view.state === 'notSetUp' && (
          <span data-testid={IDS.saveFirst} className="text-ink-muted">
            Save the settings first
          </span>
        )}
        {usesSaved && (
          <span id={noteId} data-testid={IDS.usesSaved} className="text-ink-muted">
            Uses the saved settings
          </span>
        )}
        {/* Off, but still focusable: disabling the focused button would drop focus to the page. */}
        <button
          type="button"
          data-testid={IDS.runNow}
          className="btn-ghost"
          aria-disabled={off || undefined}
          aria-describedby={usesSaved ? noteId : undefined}
          onClick={() => !off && onRunNow()}
        >
          Back up now
        </button>
      </div>
      <p data-testid={IDS.detail} className="basis-full wrap-anywhere text-ink-muted">
        {view.detail}
      </p>
      {error !== null && (
        <p role="alert" data-testid={IDS.cardError} className="basis-full wrap-anywhere text-bad">
          {error}
        </p>
      )}
      <p
        data-testid={IDS.filesNote}
        className={`min-w-0 basis-full rounded-md px-3 py-2 wrap-anywhere max-sm:order-2 ${view.files.included ? 'bg-panel-2' : 'bg-warn-soft text-warn'}`}
      >
        {view.files.note}
      </p>
    </div>
  );
}
