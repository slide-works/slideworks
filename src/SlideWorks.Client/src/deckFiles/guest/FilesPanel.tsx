import type { AudienceFile } from '../../guest/audienceEvents';
import { useT } from '../../i18n/useT';
import { GuestFileRow } from './GuestFileRow';
import { GUEST_FILE_TEST_IDS } from './testIds';
import { filesLabel } from './texts';
import { useRowFocus } from './useRowFocus';

export type FilesPanelProps = { code: string; files: AudienceFile[] };

// What the Files tab shows: every file the room has, in the server's order. GuestTabs draws the tab panel round it. When
// the focused row is taken away and none follows it, the list takes the focus.
export function FilesPanel({ code, files }: FilesPanelProps) {
  const t = useT();
  const { box, onFocus, onBlur } = useRowFocus(files, (list, options) => list?.focus(options));
  return (
    <div
      ref={box}
      onFocus={onFocus}
      onBlur={onBlur}
      tabIndex={-1}
      role="group"
      aria-label={filesLabel(t)}
      data-testid={GUEST_FILE_TEST_IDS.list}
      className="flex flex-col gap-[9px] rounded-xl bg-white/10 p-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--sw-accent-glow)"
    >
      {files.map((file) => (
        <div key={file.id} data-file={file.id} className="contents">
          <GuestFileRow file={file} code={code} />
        </div>
      ))}
    </div>
  );
}
