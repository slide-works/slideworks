import type { AudienceFile } from '../../guest/audienceEvents';
import { useT } from '../../i18n/useT';
import { GuestFileRow } from './GuestFileRow';
import { GUEST_FILE_TEST_IDS } from './testIds';
import { forThisSlide } from './texts';

export type SlideFilesCardProps = { code: string; files: AudienceFile[] };

// "For this slide", under the slide: the files that go with the slide on screen (those the state marks `here`). Nothing
// when there are none. Hidden with the tab bar on a phone held sideways.
export function SlideFilesCard({ code, files }: SlideFilesCardProps) {
  const t = useT();
  if (files.length === 0) return null;
  return (
    <div
      data-testid={GUEST_FILE_TEST_IDS.card}
      className="mb-3 flex shrink-0 flex-col gap-[9px] rounded-xl bg-white/10 p-3 [@media(orientation:landscape)_and_(max-height:500px)]:hidden"
    >
      <b className="text-sm font-semibold">{forThisSlide(t)}</b>
      {files.map((file) => (
        <GuestFileRow key={file.id} file={file} code={code} />
      ))}
    </div>
  );
}
