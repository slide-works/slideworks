import { PIN_INPUT_TEST_IDS as IDS } from './testIds';

// How far the pin reaches from the spot it marks, in px: well clear of the finger on that spot.
export const PIN_HEIGHT = 44;

// A pin with its tip on the spot, given as shares of the pad out of 100. Flipped, it hangs under the spot.
export function PinMark({ left, top, flipped }: { left: number; top: number; flipped: boolean }) {
  return (
    <svg
      aria-hidden="true"
      data-testid={IDS.pin}
      data-flipped={flipped || undefined}
      width="26"
      height={PIN_HEIGHT}
      viewBox={`0 0 26 ${PIN_HEIGHT}`}
      // White round the accent colour, and a shadow round the white, so it shows on any picture.
      className={`pointer-events-none absolute z-10 -translate-x-1/2 overflow-visible drop-shadow-[0_0_2px_rgb(0_0_0/.7)] ${flipped ? '-scale-y-100' : '-translate-y-full'}`}
      style={{ left: `${left}%`, top: `${top}%` }}
    >
      <path
        d="M13 44C10 34 1 25 1 13a12 12 0 0 1 24 0c0 12-9 21-12 31Z"
        fill="var(--sw-accent)"
        stroke="#fff"
        strokeWidth="2"
      />
      <circle cx="13" cy="13" r="4.5" fill="#fff" />
    </svg>
  );
}
