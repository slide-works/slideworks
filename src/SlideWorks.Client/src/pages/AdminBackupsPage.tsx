import { useEffect, useRef, type FormEvent } from 'react';
import { DestinationForm } from '../admin/backups/DestinationForm';
import { PassphraseFields } from '../admin/backups/PassphraseFields';
import { RecentBackups } from '../admin/backups/RecentBackups';
import { ScheduleFields } from '../admin/backups/ScheduleFields';
import { StatusCard } from '../admin/backups/StatusCard';
import { ADMIN_BACKUPS_TEST_IDS as IDS } from '../admin/backups/testIds';
import { useAdminBackups } from '../admin/backups/useAdminBackups';
import { AdminSubNav } from '../components/AdminSubNav';
import { useLeaveGuard } from '../components/unsaved/useLeaveGuard';

// /admin/backups: how backups stand, one form with one Save for where, when and the passphrase, and the newest runs.
export function AdminBackupsPage() {
  const backups = useAdminBackups();
  const { state, saving, saveError, change } = backups;
  const { dialog } = useLeaveGuard({ unsaved: backups.changed, busy: saving, what: 'page' });
  const refusal = useRef<HTMLParagraphElement>(null);
  const savedLine = useRef<HTMLSpanElement>(null);
  const submitted = useRef(false);

  // The fields and Save are off while the save runs: once it has answered, focus moves to the refusal or to the Saved
  // line.
  useEffect(() => {
    if (saving || !submitted.current) return;
    submitted.current = false;
    if (saveError === null) {
      savedLine.current?.focus();
    } else {
      refusal.current?.focus();
      // Focusing alone can leave it under the Save bar.
      refusal.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [saving, saveError]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!backups.savable || saving) return;
    submitted.current = true;
    backups.save();
  }

  return (
    <section data-testid={IDS.page} className="grid grid-cols-1 gap-5">
      <AdminSubNav />
      {state.kind === 'loading' && (
        <p data-testid={IDS.loading} className="text-meta text-ink-muted">
          Loading…
        </p>
      )}
      {state.kind === 'failed' && (
        <div className="grid gap-3">
          <h2 className="text-lg font-bold tracking-tight text-ink">
            {state.adminsOnly ? 'Admins only' : 'Backups'}
          </h2>
          <p role="alert" data-testid={IDS.failed} className="panel px-4 py-3 text-meta text-bad">
            {state.message}
          </p>
        </div>
      )}
      {state.kind === 'loaded' && (
        <div className="grid grid-cols-1 gap-4">
          <StatusCard
            view={state.view}
            starting={backups.starting}
            error={backups.cardError}
            unsaved={backups.changed}
            saving={saving}
            onRunNow={backups.runNow}
          />
          <form noValidate onSubmit={submit}>
            {/* A field reached by the keyboard is scrolled clear of the Save bar. */}
            <fieldset
              disabled={saving}
              className="grid min-w-0 grid-cols-1 gap-4 [&_:is(input,select,button)]:scroll-mb-20"
            >
              <DestinationForm
                view={state.view}
                draft={state.draft}
                change={change}
                testing={backups.testing}
                testResult={backups.testResult}
                onTest={backups.test}
              />
              <ScheduleFields draft={state.draft} schedule={state.view.schedule} change={change} />
              <PassphraseFields
                draft={state.draft}
                saved={state.view.settings?.passphrase ?? null}
                change={change}
              />
            </fieldset>
            {/* Outside the sticky bar: a long one would cover the fields. */}
            {saveError !== null && (
              <p
                ref={refusal}
                role="alert"
                tabIndex={-1}
                data-testid={IDS.saveError}
                className="mt-4 scroll-mb-20 text-meta wrap-anywhere text-bad outline-none"
              >
                {saveError}
              </p>
            )}
            <div className="sticky bottom-0 z-20 flex flex-wrap items-center justify-end gap-2 bg-ground py-3">
              <span
                ref={savedLine}
                role="status"
                tabIndex={-1}
                data-testid={IDS.saved}
                className="mr-auto rounded-sm text-meta text-ink-muted focus-visible:outline-2 focus-visible:outline-accent"
              >
                {state.view.settings !== null && `Saved ${state.view.settings.saved}`}
              </span>
              <button
                type="submit"
                data-testid={IDS.save}
                className="btn-primary"
                disabled={!backups.savable || saving}
              >
                Save
              </button>
            </div>
          </form>
          {state.view.runs.length > 0 && <RecentBackups runs={state.view.runs} />}
        </div>
      )}
      {dialog}
    </section>
  );
}
