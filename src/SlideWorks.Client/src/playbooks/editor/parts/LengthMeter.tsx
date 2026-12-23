import { filesText } from '../../pages/fileList/filesText';
import { PARTS_TEST_IDS } from './testIds';
import { JOINED_LIMIT } from './partsModel';

// The joined length and the files the pages bring, live from the draft. Amber over the limit; it never blocks a save (D11).
export function LengthMeter({ length, files }: { length: number; files: number }) {
  const over = length > JOINED_LIMIT;
  return (
    <div className="grid gap-0.5">
      <span
        data-testid={PARTS_TEST_IDS.meter}
        data-over={over}
        className={`text-meta ${over ? 'text-warn' : 'text-ink-muted'}`}
      >
        {length.toLocaleString('en-US')} / 50,000 characters joined
        {files > 0 && ` · ${filesText(files)}`}
      </span>
      {over && (
        <span data-testid={PARTS_TEST_IDS.meterNote} className="text-meta text-warn">
          Longer than one prompt usually is. It still saves.
        </span>
      )}
    </div>
  );
}
