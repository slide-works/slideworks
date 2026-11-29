import { CAPTIONS_TEST_IDS } from '../../captions/testIds';
import styles from './CaptionsLayer.module.css';
import { useScreenCaptions } from './useScreenCaptions';

// The captions bar over the big screen's canvas, above the join bar (SW-884 D18, D31): the last final lines as heard.
// It shows only while the deck look's captions flag is on, the room is live and there is a line to show; with no provider
// it renders nothing, so the deck page, RenderPage and thumbnails are unchanged.
export function CaptionsLayer({ enabled }: { enabled: boolean }) {
  const feed = useScreenCaptions();
  if (!enabled || feed === null || feed.state?.state !== 'live' || feed.lines.length === 0) {
    return null;
  }
  return (
    <div className={styles.bar} data-testid={CAPTIONS_TEST_IDS.screenBar} aria-live="off">
      {feed.lines.map((line) => (
        <p key={line.seq} className={styles.line} data-testid={CAPTIONS_TEST_IDS.screenLine}>
          {line.text}
        </p>
      ))}
    </div>
  );
}
