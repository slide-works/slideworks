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

  // The fields are off while the save runs: focus moves to the refusal once they are back.
  useEffect(() => {
    if (!saving && saveError !== null) refusal.current?.focus();
  }, [saving, saveError]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (backups.savable && !saving) backups.save();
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
            <div className="sticky bottom-0 z-20 flex flex-wrap items-center justify-end gap-2 bg-ground py-3">
              {saveError !== null && (
                <p
                  ref={refusal}
                  role="alert"
                  tabIndex={-1}
                  data-testid={IDS.saveError}
                  className="basis-full text-meta wrap-anywhere text-bad outline-none"
                >
                  {saveError}
                </p>
              )}
              {state.view.settings !== null && (
                <span data-testid={IDS.saved} className="mr-auto text-meta text-ink-muted">
                  Saved {state.view.settings.saved}
                </span>
              )}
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
