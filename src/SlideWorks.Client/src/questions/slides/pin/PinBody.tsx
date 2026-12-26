import { useState, type CSSProperties } from 'react';
import { useT } from '../../../i18n/useT';
import { useImageSrc } from '../../../slides/ImageSrcContext';
import type { QuestionBodyProps } from '../bodies';
import { busiestPart, pinCount } from '../texts';
import { HeatMap } from './HeatMap';
import styles from './PinBody.module.css';
import { PIN_SLIDE_TEST_IDS as IDS } from './testIds';

// The pin slide's body: the picture, whole, as large as the body lets it be and at most twice its own size, and over it
// the heat map of the pins while the room sees them. Its box has the picture's shape, so check_deck measures what is
// drawn, and a pin's x and y (parts of the picture) are parts of the box. The heat map lies inside that box, and is drawn
// only once the natural size is known: before that, and when the picture fails, the box doesn't have the picture's shape.
export function PinBody({ slots, screen, hidden }: QuestionBodyProps<'pin'>) {
  const t = useT();
  const imageSrc = useImageSrc();
  // The size is kept with the picture's id: after a swap, the box must not be ready with the old picture's shape.
  const [loaded, setLoaded] = useState<{ image: string; width: number; height: number } | null>(
    null,
  );
  const natural = loaded !== null && loaded.image === slots.image.image ? loaded : null;
  const size =
    natural === null
      ? undefined
      : ({
          '--sw-pin-max': `${2 * natural.width}px`,
          '--sw-pin-ratio': natural.width / natural.height,
        } as CSSProperties);
  const results = !hidden && screen?.results?.type === 'pin' ? screen.results : null;
  const pins = results?.dots.reduce((sum, [, , count]) => sum + count, 0) ?? 0;
  return (
    <div className={styles.space}>
      <div className={styles.picture} style={size} data-loading={natural === null ? '' : undefined}>
        <img
          data-testid={IDS.picture}
          className={styles.image}
          src={imageSrc(slots.image.image)}
          alt={slots.image.alt}
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            if (naturalWidth > 0 && naturalHeight > 0) {
              setLoaded({
                image: slots.image.image,
                width: naturalWidth,
                height: naturalHeight,
              });
            }
          }}
        />
        {natural !== null && results !== null && pins > 0 ? (
          <HeatMap dots={results.dots} ratio={natural.width / natural.height} />
        ) : null}
        {results !== null && pins > 0 ? (
          <p data-testid={IDS.summary} className="sr-only">
            <span>{pinCount(t, pins)}</span>
            {results.busiest === null ? null : (
              <span className="block">{busiestPart(t, results.busiest.region)}</span>
            )}
          </p>
        ) : null}
      </div>
    </div>
  );
}
