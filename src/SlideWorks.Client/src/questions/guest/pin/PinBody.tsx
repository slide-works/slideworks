import { type CSSProperties } from 'react';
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
import { usePicture } from './usePicture';

// The pad's width in the design, which leaves room beside it for a thumb to scroll the card.
const PAD_WIDTH = 240;
// The shape held while the picture's own isn't known: the design's picture.
const SHAPE = 1000 / 560;

// A pin on a guest's phone: the question's picture on the pad, and the pin where they tapped or dragged it.
export function PinBody({ ask, draft, onChange, locked }: QuestionBodyProps<PinAsk>) {
  const t = useT();
  const imageSrc = useImageSrc();
  const { image, alt } = ask.image;
  const picture = usePicture(image);
  const { loading, failed } = picture;
  const shape = picture.shape ?? SHAPE;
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
      className="@container flex flex-col gap-2.5 [&_input]:scroll-mt-[calc(var(--hint)+var(--sticky-top,0px))]"
      style={{ '--hint': `${above}px` } as CSSProperties}
    >
      {/* Stuck over the picture while that is in view. With large text it would cover too much, and scrolls away. It
          keeps its place when there is nothing to do, or no picture to tap, so what is under it doesn't move. */}
      <p
        ref={stick}
        data-testid={IDS.hint}
        dir="auto"
        className={`top-(--sticky-top,0px) z-20 bg-white py-0.5 text-center text-[0.75rem] leading-tight text-(--sw-muted) @min-[14rem]:sticky @max-[14rem]:hyphens-auto ${locked || failed ? 'invisible' : ''}`}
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
          {/* Nothing lands on the picture itself, so a long press can't lift it or open its menu. A failed one stays,
              unseen, until it is tried again. */}
          <img
            key={picture.key}
            data-testid={IDS.picture}
            src={imageSrc(image)}
            alt={failed ? '' : alt}
            draggable={false}
            className={`pointer-events-none size-full select-none ${loading || failed ? 'opacity-0' : ''}`}
            onLoad={({ currentTarget }) => picture.onLoad(currentTarget)}
            onError={picture.onError}
          />
          {/* With no picture there is nothing to tap on: the box keeps the finger from the pad, and the sliders work. */}
          {failed && (
            <div
              data-testid={IDS.blank}
              className="absolute inset-0 cursor-default"
              onPointerDown={(event) => event.stopPropagation()}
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
