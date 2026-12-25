import { useRef, type KeyboardEvent } from 'react';
import { onPad, PAD_MAX, PAD_MIDDLE, type PadPoint } from './padPoint';
import { PLACE_PAD_TEST_IDS as IDS } from './testIds';

export type PadAxis = {
  // The slider's name, shown above it
  name: string;
  // What a screen reader says for a placed value. It gets a whole number from 0 to 100, not the pad's 0 to 1000.
  valueText(percent: number): string;
};

export type PadAxes = { x: PadAxis; y: PadAxis };

// A hundredth of the way for an arrow, a tenth for Page Up and Down.
const MOVES: Record<string, (value: number) => number> = {
  ArrowLeft: (v) => v - 10,
  ArrowDown: (v) => v - 10,
  ArrowRight: (v) => v + 10,
  ArrowUp: (v) => v + 10,
  PageDown: (v) => v - 100,
  PageUp: (v) => v + 100,
  Home: () => 0,
  End: () => PAD_MAX,
};

// Where y counts from the top, up on the pad is a lower value, so the second slider's up and down keys trade places.
const UPSIDE_DOWN: Record<string, string> = {
  ArrowUp: 'ArrowDown',
  ArrowDown: 'ArrowUp',
  PageUp: 'PageDown',
  PageDown: 'PageUp',
};

export type PadSlidersProps = {
  axes: PadAxes;
  // What a screen reader says on both sliders while nothing is placed
  notPlaced: string;
  // Which edge y is 0 at, as on the pad
  yFrom: 'top' | 'bottom';
  value: PadPoint | null;
  onChange(value: PadPoint | null): void;
  locked: boolean;
};

// The same spot as two sliders, for keys and screen readers and anyone who likes them better. With nothing placed both
// stand faded in the middle, and the first key places it there.
export function PadSliders({ axes, notPlaced, yFrom, value, onChange, locked }: PadSlidersProps) {
  // The value under a finger that has just touched a slider. A touch sets the slider at once, so a swipe that turns out
  // to scroll the card (the pointer is cancelled) puts this back.
  const touched = useRef<{ value: PadPoint | null } | null>(null);

  return (
    <div className="grid gap-1">
      {(['x', 'y'] as const).map((axis) => {
        const { name, valueText } = axes[axis];
        const at = value ?? PAD_MIDDLE;
        const set = (to: number) => onChange({ ...at, [axis]: onPad(to) });
        const onKeyDown = (event: KeyboardEvent) => {
          const flipped = axis === 'y' && yFrom === 'top';
          const move = MOVES[(flipped && UPSIDE_DOWN[event.key]) || event.key];
          if (!move || event.altKey || event.ctrlKey || event.metaKey) return;
          // Ours alone: the card doesn't scroll by it.
          event.preventDefault();
          if (locked) return;
          if (value === null) onChange(PAD_MIDDLE);
          else set(move(at[axis]));
        };
        return (
          <label key={axis} className="grid gap-1 text-[0.75rem] leading-tight font-semibold">
            <span dir="auto">{name}</span>
            {/* Left to right as the pad is, so Left and Right move the way the spot does. */}
            <input
              type="range"
              dir="ltr"
              data-testid={axis === 'x' ? IDS.across : IDS.up}
              min={0}
              max={PAD_MAX}
              value={at[axis]}
              aria-valuetext={value ? valueText(Math.round(value[axis] / 10)) : notPlaced}
              aria-disabled={locked}
              onKeyDown={onKeyDown}
              onPointerDown={(event) => {
                // A right click is for the browser's menu, not for placing.
                touched.current = locked || event.button !== 0 ? null : { value };
              }}
              onPointerUp={() => {
                // The thumb of a slider with nothing placed already stands in the middle, so a tap on it changes
                // nothing by itself.
                if (touched.current && value === null && !locked) onChange(PAD_MIDDLE);
                touched.current = null;
              }}
              onPointerCancel={() => {
                if (touched.current && !locked) onChange(touched.current.value);
                touched.current = null;
              }}
              onChange={(event) => {
                if (!locked) set(event.currentTarget.valueAsNumber);
              }}
              className={`h-11 w-full touch-pan-y accent-(--sw-accent) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-dark) not-focus-visible:aria-disabled:opacity-60 ${value === null ? 'not-focus-visible:opacity-50' : 'cursor-pointer'}`}
            />
          </label>
        );
      })}
    </div>
  );
}
