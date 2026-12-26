import type { ReactNode } from 'react';
import type { PadPoint } from './padPoint';
import { PadSliders, type PadAxes } from './PadSliders';
import { PLACE_PAD_TEST_IDS as IDS } from './testIds';
import { usePadPointer } from './usePadPointer';

// A pad is no taller than this; a tall one is narrower instead, so its shape is kept.
const MAX_HEIGHT = 320;
// What a finger needs, around a pad thinner than this.
const TOUCH = 44;

export type PlacePadProps = {
  // The accessible name of the pad and its sliders
  label: string;
  // The widest the pad gets, in px
  width: number;
  // Its width over its height
  aspect: number;
  // Which edge y is 0 at
  yFrom: 'top' | 'bottom';
  value: PadPoint | null;
  onChange(value: PadPoint | null): void;
  onDone(value: PadPoint): void;
  locked: boolean;
  axes: PadAxes;
  // What a screen reader says on the sliders while value is null
  notPlaced: string;
  // What is drawn on the box, marks and all
  children: ReactNode;
  // Words over the pad, and between it and the sliders, such as a grid's four labels. They take the room they need,
  // and a swipe on them scrolls. Laid out left to right, as the pad is.
  above?: ReactNode;
  below?: ReactNode;
};

// A spot placed by tap, drag or keys, for the grid and the pin. Only the pad keeps a swipe to itself, and not once it
// is locked; around it and on the sliders the card scrolls. A right-to-left page doesn't mirror it.
export function PlacePad(props: PlacePadProps) {
  const { label, width, aspect, yFrom, value, onChange, locked, axes, notPlaced } = props;
  const { above, below, children } = props;
  const { box, handlers } = usePadPointer(props);
  const wide = Math.min(width, MAX_HEIGHT * aspect);

  return (
    <div role="group" aria-label={label} data-testid={IDS.root} className="flex flex-col gap-2">
      {above && <div dir="ltr">{above}</div>}
      <div
        {...handlers}
        data-testid={IDS.surface}
        dir="ltr"
        aria-disabled={locked}
        className="mx-auto flex max-w-full touch-none items-center justify-center select-none [-webkit-touch-callout:none] not-aria-disabled:cursor-crosshair aria-disabled:touch-auto"
        style={{ width: Math.max(wide, TOUCH), minHeight: TOUCH }}
      >
        <div
          ref={box}
          data-testid={IDS.box}
          className="relative min-h-0 max-w-full shrink-0"
          style={{ width: wide, aspectRatio: aspect }}
        >
          {children}
        </div>
      </div>
      {below && <div dir="ltr">{below}</div>}
      <PadSliders
        axes={axes}
        notPlaced={notPlaced}
        yFrom={yFrom}
        value={value}
        onChange={onChange}
        locked={locked}
      />
    </div>
  );
}
