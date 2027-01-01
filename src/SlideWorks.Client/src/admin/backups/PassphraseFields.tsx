import type { BackupSettingsView } from '../../api/types';
import type { BackupDraft } from './backupDraft';
import { Field } from './Field';
import { ADMIN_BACKUPS_TEST_IDS as IDS } from './testIds';

export function PassphraseFields({
  draft,
  saved,
  change,
}: {
  draft: BackupDraft;
  saved: BackupSettingsView['passphrase'] | null;
  change(part: Partial<BackupDraft>): void;
}) {
  const differ = draft.passphraseAgain !== '' && draft.passphrase !== draft.passphraseAgain;
  return (
    <div className="panel grid grid-cols-1 gap-3 p-4">
      <h3 className="text-sm font-bold text-ink">Passphrase</h3>
      {saved !== null && (
        <p data-testid={IDS.passphraseNote} className="text-meta text-ink-muted">
          Passphrase {saved.number}, set {saved.set}. Backups made with an older passphrase still
          need that one.
        </p>
      )}
      <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
        <Field label="New passphrase" hint="12 to 256 characters.">
          {(control) => (
            <input
              {...control}
              data-testid={IDS.passphrase}
              type="password"
              autoComplete="new-password"
              className="field w-full"
              value={draft.passphrase}
              onChange={(event) => change({ passphrase: event.target.value })}
            />
          )}
        </Field>
        <Field
          label="Type it again"
          hint={
            differ ? <span className="text-bad">The two passphrases don&apos;t match.</span> : ''
          }
          hintTestId={IDS.mismatch}
        >
          {(control) => (
            <input
              {...control}
              data-testid={IDS.passphraseAgain}
              type="password"
              autoComplete="new-password"
              aria-invalid={differ || undefined}
              className="field w-full"
              value={draft.passphraseAgain}
              onChange={(event) => change({ passphraseAgain: event.target.value })}
            />
          )}
        </Field>
      </div>
      <p className="rounded-md bg-warn-soft px-3 py-2 text-meta text-warn">
        Without the passphrase nobody can open a backup. Keep it somewhere other than this server.
      </p>
    </div>
  );
}
