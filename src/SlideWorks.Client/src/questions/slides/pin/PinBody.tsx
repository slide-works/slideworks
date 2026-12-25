import { useState, type CSSProperties } from 'react';
import { useImageSrc } from '../../../slides/ImageSrcContext';
import type { QuestionBodyProps } from '../bodies';
import styles from './PinBody.module.css';

// The pin slide's body with no live data: the picture, whole, as large as the body lets it be and at most twice its own
// size. Its box has the picture's shape, so check_deck measures what is drawn, and a pin's x and y (parts of the
// picture) are percentages of the box. What is drawn over the picture goes inside that box, after the img, with
// position absolute and inset 0, and only once the natural size is known: before that, and when the picture fails, the
// box doesn't have the picture's shape.
// TODO: the heat map of the pins is drawn over this picture.
export function PinBody({ slots }: QuestionBodyProps<'pin'>) {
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
  return (
    <div className={styles.space}>
      <div className={styles.picture} style={size} data-loading={natural === null ? '' : undefined}>
        <img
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
      </div>
    </div>
  );
}
