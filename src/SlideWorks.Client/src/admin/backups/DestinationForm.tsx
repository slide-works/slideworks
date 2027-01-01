import type { AdminBackupsView, BackupTestView } from '../../api/types';
import { addressMissing, type BackupDraft } from './backupDraft';
import { FolderFields } from './FolderFields';
import { S3Fields } from './S3Fields';
import { ADMIN_BACKUPS_TEST_IDS as IDS } from './testIds';

const CHOICES = [
  { provider: 's3', label: 'S3 bucket', testId: IDS.s3Choice },
  { provider: 'folder', label: 'Folder', testId: IDS.folderChoice },
] as const;

// Where backups go, and a test of what the form says, saved or not.
export function DestinationForm({
  view,
  draft,
  change,
  testing,
  testResult,
  onTest,
}: {
  view: AdminBackupsView;
  draft: BackupDraft;
  change(part: Partial<BackupDraft>): void;
  testing: boolean;
  testResult: BackupTestView | null;
  onTest(): void;
}) {
  const off = testing || addressMissing(draft);
  return (
    <div className="panel grid grid-cols-1 gap-3 p-4">
      <h3 className="text-sm font-bold text-ink">Where backups go</h3>
      <div
        role="group"
        aria-label="Where backups go"
        className="inline-flex justify-self-start overflow-hidden rounded-md border border-edge"
      >
        {CHOICES.map((choice) => (
          <button
            key={choice.provider}
            type="button"
            data-testid={choice.testId}
            aria-pressed={draft.provider === choice.provider}
            className="tap px-3 py-1.5 text-meta text-ink-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent aria-pressed:bg-accent-soft aria-pressed:font-semibold aria-pressed:text-accent-dark"
            onClick={() => change({ provider: choice.provider })}
          >
            {choice.label}
          </button>
        ))}
      </div>
      {draft.provider === 's3' ? (
        <S3Fields
          draft={draft}
          regions={view.regions}
          hasSecretKey={view.settings?.destination.s3?.hasSecretKey ?? false}
          locked={view.state === 'locked'}
          change={change}
        />
      ) : (
        <FolderFields draft={draft} change={change} />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid={IDS.test}
          className="btn-ghost"
          aria-disabled={off || undefined}
          onClick={() => !off && onTest()}
        >
          Test connection
        </button>
        <span
          role="status"
          data-testid={IDS.testResult}
          className={`min-w-0 text-meta wrap-anywhere ${testResult?.ok ? 'text-ok' : 'text-bad'}`}
        >
          {testResult?.message}
        </span>
      </div>
    </div>
  );
}
