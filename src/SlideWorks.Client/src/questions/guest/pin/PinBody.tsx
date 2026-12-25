import { useState, type CSSProperties } from 'react';
import { useT } from '../../../i18n/useT';
import { useImageSrc } from '../../../slides/ImageSrcContext';
import type { PinAsk } from '../../types';
import type { QuestionBodyProps } from '../inputs';
import { PlacePad } from '../pad/PlacePad';
import {
  acrossLabel,
  downLabel,
  dragPin,
  dropPinLabel,
  notPlaced,
  sliderValue,
  tapToPin,
} from '../texts';
import { PIN_HEIGHT, PinMark } from './PinMark';
import { useRoomUnderHint } from './room';
import { PIN_INPUT_TEST_IDS as IDS } from './testIds';

// The pad's width in the design, which leaves room beside it for a thumb to scroll the card.
const PAD_WIDTH = 240;
// The shape held while the picture's own isn't known: the design's picture.
const SHAPE = 1000 / 560;

// The picture that has loaded or failed, by its name. Its shape is null when it failed.
type Loaded = { image: string; shape: number | null };

// A pin on a guest's phone: the question's picture on the pad, and the pin where they tapped or dragged it.
export function PinBody({ ask, draft, onChange, locked }: QuestionBodyProps<PinAsk>) {
  const t = useT();
  const imageSrc = useImageSrc();
  const { image, alt } = ask.image;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // A shape counts only for the picture it was measured on, so one swapped for another waits again.
  const loading = loaded?.image !== image;
  const failed = !loading && loaded.shape === null;
  const shape = (!loading && loaded.shape) || SHAPE;
  const { stick, tallest, above } = useRoomUnderHint();

  const width = Math.min(PAD_WIDTH, tallest * shape);
  const height = width / shape;
  // A picture too flat to hold the pin keeps room over itself for it, and never flips it.
  const flat = height < 2 * PIN_HEIGHT;

  const [x, y] = draft;
  const value = x == null || y == null ? null : { x, y };
  const percent = (at: number) => sliderValue(t, at);

  return (
    <div
      data-testid={IDS.input}
      className="@container flex flex-col gap-2.5 [&_input]:scroll-mt-(--hint)"
      style={{ '--hint': `${above}px` } as CSSProperties}
    >
      {/* Stuck over the picture while that is in view. With large text it would cover too much, and scrolls away. It
          keeps its place when there is nothing to do, so the picture doesn't move. */}
      <p
        ref={stick}
        data-testid={IDS.hint}
        dir="auto"
        className={`top-0 z-20 bg-white py-0.5 text-center text-[0.75rem] leading-tight text-(--sw-muted) @min-[14rem]:sticky @max-[14rem]:hyphens-auto ${locked && !loading ? 'invisible' : ''}`}
      >
        {value ? dragPin(t) : tapToPin(t)}
      </p>
      <PlacePad
        label={dropPinLabel(t)}
        width={width}
        aspect={shape}
        yFrom="top"
        value={value}
        onChange={(place) => onChange(place ? [place.x, place.y] : [null, null])}
        // Letting go has nothing to add: the pin is already where the finger left it.
        onDone={() => {}}
        locked={locked || loading}
        axes={{
          x: { name: acrossLabel(t), valueText: percent },
          y: { name: downLabel(t), valueText: percent },
        }}
        notPlaced={notPlaced(t)}
        above={
          failed ? (
            <p data-testid={IDS.alt} dir="auto" className="pb-0.5 text-center text-[0.75rem]">
              {alt}
            </p>
          ) : flat && !loading ? (
            <div style={{ height: PIN_HEIGHT - 8 }} />
          ) : undefined
        }
      >
        <div className="absolute inset-0 bg-(--sw-paper) outline-2 outline-(--sw-grid)">
          {!failed && (
            // Nothing lands on the picture itself, so a long press can't lift it or open its menu.
            <img
              key={image}
              data-testid={IDS.picture}
              src={imageSrc(image)}
              alt={alt}
              draggable={false}
              className={`pointer-events-none size-full select-none ${loading ? 'opacity-0' : ''}`}
              onLoad={({ currentTarget }) => {
                const { naturalWidth: w, naturalHeight: h } = currentTarget;
                setLoaded({ image, shape: w > 0 && h > 0 ? w / h : null });
              }}
              onError={() => setLoaded({ image, shape: null })}
            />
          )}
        </div>
        {value && !loading && (
          <PinMark
            left={value.x / 10}
            top={value.y / 10}
            flipped={!flat && (value.y / 1000) * height < PIN_HEIGHT}
          />
        )}
      </PlacePad>
    </div>
  );
}
