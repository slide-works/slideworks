import type { BackupDraft } from './backupDraft';
import { Field } from './Field';
import { ADMIN_BACKUPS_TEST_IDS as IDS } from './testIds';

export function FolderFields({
  draft,
  change,
}: {
  draft: BackupDraft;
  change(part: Partial<BackupDraft>): void;
}) {
  return (
    <Field
      label="Folder on the server"
      hint="The full path, as the server sees it. It must exist. Use a folder on another disk: a backup on this one is lost with it."
    >
      {(control) => (
        <input
          {...control}
          data-testid={IDS.folderPath}
          className="field w-full"
          value={draft.folderPath}
          onChange={(event) => change({ folderPath: event.target.value })}
        />
      )}
    </Field>
  );
}
