import type { AudienceFile } from '../../guest/audienceEvents';
import { GuestFileRow } from './GuestFileRow';
import { GUEST_FILE_TEST_IDS } from './testIds';

export type FilesPanelProps = { code: string; files: AudienceFile[] };

// What the Files tab shows: every file the room has, in the server's order. GuestTabs draws the tab panel round it.
export function FilesPanel({ code, files }: FilesPanelProps) {
  return (
    <div
      data-testid={GUEST_FILE_TEST_IDS.list}
      className="flex flex-col gap-[9px] rounded-xl bg-white/10 p-3"
    >
      {files.map((file) => (
        <GuestFileRow key={file.id} file={file} code={code} />
      ))}
    </div>
  );
}
