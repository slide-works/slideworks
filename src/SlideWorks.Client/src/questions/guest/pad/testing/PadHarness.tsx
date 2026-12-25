import { useState } from 'react';
import type { PadPoint } from '../padPoint';
import type { PadAxes } from '../PadSliders';
import { PlacePad } from '../PlacePad';

export type PadHarnessProps = {
  yFrom?: 'top' | 'bottom';
  width?: number;
  aspect?: number;
  start?: PadPoint | null;
  label?: string;
  // The sliders' names
  names?: readonly [string, string];
  // A grid's labels: the high end of y over the pad, and the other three under it
  ends?: readonly [string, string, string, string];
  locked?: boolean;
  // Lines that turn up above the pad, as results do
  arrived?: number;
  // What the pad reported
  onChange?(value: PadPoint | null): void;
  onDone?(value: PadPoint): void;
};

const valueText = (percent: number) => `${percent} of 100`;

// A pad as a card holds it: in a box that scrolls, with room above and below, and its caller's state and mark.
export function PadHarness({
  yFrom = 'bottom',
  width = 240,
  aspect = 1,
  start = null,
  label = 'Place the first idea',
  names = ['Effort', 'Value'],
  ends,
  locked = false,
  arrived = 0,
  onChange,
  onDone,
}: PadHarnessProps) {
  const [value, setValue] = useState(start);
  const axes: PadAxes = { x: { name: names[0], valueText }, y: { name: names[1], valueText } };
  return (
    <div
      data-testid="harness-scroll"
      className="h-[560px] overflow-y-auto bg-white px-3 [overflow-wrap:anywhere]"
    >
      {Array.from({ length: arrived }, (_, i) => (
        <p key={i} data-testid="harness-arrived">
          {i}
        </p>
      ))}
      <div className="h-24" />
      <PlacePad
        label={label}
        width={width}
        aspect={aspect}
        yFrom={yFrom}
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange?.(next);
        }}
        onDone={(end) => onDone?.(end)}
        locked={locked}
        axes={axes}
        notPlaced="Not placed yet"
        above={ends && <p dir="auto">{ends[0]}</p>}
        below={
          ends && (
            <div data-testid="harness-below" className="grid grid-cols-3 gap-1 text-[0.75rem]">
              {ends.slice(1).map((end) => (
                <p key={end} dir="auto">
                  {end}
                </p>
              ))}
            </div>
          )
        }
      >
        <div className="absolute inset-0 border border-slate-300" />
        {value && (
          // A new element on every move, so the finger's mark goes while it is being dragged.
          <span
            key={`${value.x}-${value.y}`}
            data-testid="harness-mark"
            className="absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue-600"
            style={{
              left: `${value.x / 10}%`,
              top: `${(yFrom === 'top' ? value.y : 1000 - value.y) / 10}%`,
            }}
          />
        )}
      </PlacePad>
      <output data-testid="harness-value">{value ? `${value.x},${value.y}` : '-'}</output>
      <div className="h-[600px]" />
    </div>
  );
}
