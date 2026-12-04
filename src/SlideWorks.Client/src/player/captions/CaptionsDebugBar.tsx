import { CAPTIONS_TEST_IDS as IDS } from '../../captions/testIds';
import type { CaptionLine } from '../../captions/types';
import styles from './CaptionsLayer.module.css';

// The big screen's captions while an admin has caption debug on (/admin/translations): the last finals and the line still
// being spoken, one row each, the text each came from on the left and the translation on the right. A line with no
// source (not translated) fills its row. It sits where the roll-up box does but grows with its rows; nothing rolls.
export function CaptionsDebugBar({
  lines,
  partial,
}: {
  lines: readonly CaptionLine[];
  partial: CaptionLine | null;
}) {
  return (
    <div className={`${styles.bar} ${styles.debug}`} data-testid={IDS.screenDebug} aria-live="off">
      {lines.map((line) => (
        <Row key={line.seq} line={line} testId={IDS.screenLine} />
      ))}
      {partial !== null && <Row line={partial} testId={IDS.screenPartial} quiet />}
    </div>
  );
}

function Row({ line, testId, quiet }: { line: CaptionLine; testId: string; quiet?: boolean }) {
  return (
    <div className={`${styles.debugRow} ${quiet ? styles.partial : ''}`}>
      {line.source !== undefined && (
        <span className={styles.debugSource} data-testid={IDS.screenSource} lang={line.from}>
          {line.source}
        </span>
      )}
      <span data-testid={testId} lang={line.lang}>
        {line.text}
      </span>
    </div>
  );
}
