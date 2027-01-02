import { useState } from 'react';
import { useT } from '../../../i18n/useT';
import { busiestPart, pinCount } from '../../../questions/slides/texts';
import { useImageSrc } from '../../../slides/ImageSrcContext';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';
import { placesOf } from './places';

// The width of the dot with the most pins, in rem, and less on a narrow box.
const LARGEST = 2.25;
// The smallest a dot is drawn, in rem, so that one pin beside a spot of hundreds is seen. Below it, a dot's area no
// longer goes with its pins.
const SMALLEST = 0.625;
// The tallest the picture is drawn, in rem.
const TALLEST = 20;
// The box's shape until the picture has told its own, and when it can't.
const PLAIN = 2;

// The picture with the pins on it, larger dots for more pins close together (T5 of the mock-up).
export function Pin({ answers }: KindProps<'pin'>) {
  const t = useT();
  const imageSrc = useImageSrc();
  const [shape, setShape] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const places = placesOf(answers);
  const ratio = shape ?? PLAIN;
  const most = Math.max(1, ...answers.dots.map(([, , count]) => count));
  const pins = answers.dots.reduce((sum, [, , count]) => sum + count, 0);

  return (
    <div data-testid={IDS.pin} className="grid grid-cols-1 gap-1 text-meta">
      {/* The box has the picture's shape, so a place on it is a place on the picture. */}
      <div
        className="relative rounded-md bg-panel-2"
        style={{ aspectRatio: ratio, width: `min(100%, ${ratio * TALLEST}rem)` }}
      >
        {!failed && (
          <img
            className="absolute inset-0 size-full rounded-md"
            src={imageSrc(answers.image)}
            alt={answers.alt}
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              if (naturalWidth > 0 && naturalHeight > 0) setShape(naturalWidth / naturalHeight);
            }}
            onError={() => setFailed(true)}
          />
        )}
        {answers.dots.map(([x, y, count], index) => (
          <span
            key={`${x}-${y}`}
            data-testid={IDS.pinDot}
            aria-hidden="true"
            className="absolute -translate-1/2 rounded-full border border-panel bg-accent/55 ring-1 ring-ink"
            style={{
              left: `${places[index]!.left * 100}%`,
              top: `${places[index]!.top * 100}%`,
              // The dot's area goes with its pins.
              width: `max(${SMALLEST}rem, clamp(1rem, 18%, ${LARGEST}rem) * ${Math.sqrt(count / most)})`,
              aspectRatio: 1,
            }}
          />
        ))}
      </div>
      {failed && <p className="text-ink-muted">{"The picture couldn't be loaded."}</p>}
      <p data-testid={IDS.pinBusiest} className="sr-only">
        {failed && answers.alt !== '' && <span className="block">{answers.alt}</span>}
        <span className="block">{pinCount(t, pins)}</span>
        {answers.busiest && (
          <span className="block">
            {busiestPart(t, answers.busiest.region)}, {pinCount(t, answers.busiest.count)}
          </span>
        )}
      </p>
    </div>
  );
}
