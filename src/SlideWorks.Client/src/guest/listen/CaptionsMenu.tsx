import { useState, type ReactNode } from 'react';
import { useCaptionChoices, type CaptionChoices } from './useCaptionChoices';
import { LISTEN_TEST_IDS as IDS } from './testIds';
import { useListen } from './useListen';

const SIZES: { value: CaptionChoices['captionSize']; name: string; text: string }[] = [
  { value: 's', name: 'Small', text: 'text-xs' },
  { value: 'm', name: 'Medium', text: 'text-sm' },
  { value: 'l', name: 'Large', text: 'text-base' },
];
const PLACES: { value: CaptionChoices['captionPlace']; label: string }[] = [
  { value: 'over', label: 'Over the slide' },
  { value: 'below', label: 'Below it' },
];

const choiceClass = (on: boolean) =>
  `pointer-events-auto rounded-md px-3 py-1 ${on ? 'bg-white text-black' : 'bg-white/15'}`;

// The landscape overlay's CC button and its Captions menu (D23, C12): show or hide, text size, over the slide or below
// it. Choices are remembered on the phone (C5). keepAlive re-arms the overlay's hide timer on every tap in the menu.
export function CaptionsMenu({ keepAlive }: { keepAlive?: () => void }): ReactNode {
  const [open, setOpen] = useState(false);
  const { status } = useListen();
  const { captionSize, captionPlace, captionsShown, choose } = useCaptionChoices();
  const listening = status !== 'off' && status !== 'noVoice' && status !== 'resumable';
  const pick: typeof choose = (key, value) => {
    keepAlive?.();
    choose(key, value);
  };
  return (
    <div className="pointer-events-auto relative">
      <button
        type="button"
        data-testid={IDS.ccButton}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => {
          keepAlive?.();
          setOpen(!open);
        }}
        className="rounded-full bg-white/15 px-3 py-1"
      >
        {captionsShown ? 'CC ▾' : 'CC Off ▾'}
      </button>
      {open && (
        <div
          role="group"
          aria-label="Captions"
          data-testid={IDS.ccMenu}
          className="absolute top-full left-0 z-30 mt-2 flex w-64 flex-col gap-3 rounded-xl bg-black/85 p-3 text-xs text-(--sw-night-ink)"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">CC Captions</span>
            <button
              type="button"
              role="switch"
              aria-checked={captionsShown}
              aria-label="Show captions"
              data-testid={IDS.ccShown}
              onClick={() => pick('captionsShown', !captionsShown)}
              className={choiceClass(captionsShown)}
            >
              {captionsShown ? 'On' : 'Off'}
            </button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Text size</span>
            <div className="flex gap-1">
              {SIZES.map((size) => (
                <button
                  key={size.value}
                  type="button"
                  aria-label={size.name}
                  aria-pressed={captionSize === size.value}
                  data-testid={IDS.ccSize}
                  onClick={() => pick('captionSize', size.value)}
                  className={`${choiceClass(captionSize === size.value)} ${size.text}`}
                >
                  A
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Where</span>
            <div className="flex gap-1">
              {PLACES.map((place) => (
                <button
                  key={place.value}
                  type="button"
                  aria-pressed={captionPlace === place.value}
                  data-testid={IDS.ccPlace}
                  onClick={() => pick('captionPlace', place.value)}
                  className={choiceClass(captionPlace === place.value)}
                >
                  {place.label}
                </button>
              ))}
            </div>
          </div>
          <p className="text-(--sw-night-muted)">
            {listening && !captionsShown
              ? 'Listening carries on with captions off.'
              : 'Remembered on this phone. Upright, the strip comes back.'}
          </p>
        </div>
      )}
    </div>
  );
}
