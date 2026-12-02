import { CAPTIONS_TEST_IDS } from '../../captions/testIds';
import styles from './CaptionsLayer.module.css';
import { useScreenCaptions } from './useScreenCaptions';

// The captions bar over the big screen's canvas, above the join bar (SW-884 D18, D31, changed by SW-1260): the last final
// lines, in the deck's big screen captions language (as heard by default), and, under them, the line still being spoken
// (raw, as heard), so the room reads along as the speaker talks instead of waiting for each phrase to end. Each line is
// marked with its language. While a line is being spoken only the last final shows above it, so the bar stays as tall as
// two lines of text. It shows only while the deck look's captions flag is on, the room is live and there is a line to
// show; with no provider it renders nothing, so the deck page, RenderPage and thumbnails are unchanged.
export function CaptionsLayer({ enabled }: { enabled: boolean }) {
  const feed = useScreenCaptions();
  if (
    !enabled ||
    feed === null ||
    feed.state?.state !== 'live' ||
    (feed.lines.length === 0 && feed.partial === null)
  ) {
    return null;
  }
  const finals = feed.partial === null ? feed.lines : feed.lines.slice(-1);
  return (
    <div className={styles.bar} data-testid={CAPTIONS_TEST_IDS.screenBar} aria-live="off">
      {finals.map((line) => (
        <p
          key={line.seq}
          className={styles.line}
          data-testid={CAPTIONS_TEST_IDS.screenLine}
          lang={line.lang}
        >
          {line.text}
        </p>
      ))}
      {feed.partial !== null && (
        <p
          key={`partial-${feed.partial.seq}`}
          className={`${styles.line} ${styles.partial}`}
          data-testid={CAPTIONS_TEST_IDS.screenPartial}
          lang={feed.partial.lang}
        >
          {feed.partial.text}
        </p>
      )}
    </div>
  );
}
