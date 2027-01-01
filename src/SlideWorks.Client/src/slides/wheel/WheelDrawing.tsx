import { useContext, useRef, useState } from 'react';
import { useT } from '../../i18n/useT';
import { wheelSpinning, wheelStoppedOn, wheelWithEntries } from '../../wheel/texts';
import { useSlideWheel } from '../../wheel/useSlideWheel';
import { useSpin } from '../../wheel/useSpin';
import { WheelSourceContext } from '../../wheel/WheelSource';
import { WHEEL_SLIDE_TEST_IDS as LAYOUT_IDS } from '../layouts/wheelTestIds';
import type { WheelSlots } from '../slots/wheel';
import { restAngle, slicesOf, WHEEL_RADIUS } from './slices';
import { SLIDE_WHEEL_TEST_IDS as IDS } from './testIds';
import { useWheelTurn } from './useWheelTurn';
import styles from './Wheel.module.css';
import { WheelResult } from './WheelResult';
import { WheelSlices } from './WheelSlices';

export type WheelDrawingProps = {
  slots: WheelSlots;
  // 0 before the spin, 1 after it. The live wheel says which it is, so the drawing doesn't read it.
  step: number;
};

// The wheel, its pointer and the text beside it. With nothing live under it the whole wheel stands still.
export function WheelDrawing({ slots }: WheelDrawingProps) {
  const t = useT();
  const live = useSlideWheel();
  const click = useContext(WheelSourceContext)?.spin;
  const spin = live ? click : undefined;
  const { spinning, elapsedMs } = useSpin(live);

  const slices = slicesOf(slots.entries, live?.off);
  const last = live?.last;
  // By its place in the list alone: the wheel keeps the name as it is stored, and the slide's may be a translation of
  // it, or an edit.
  const position = last ? slices.findIndex((slice) => slice.index === last.index) : -1;
  // Neither is known here before the wheel stops.
  const landed = spinning ? -1 : position;
  const name = spinning ? undefined : last?.name;

  // Where the wheel stands when it isn't turning. While it turns, this is where it stood, which the turn starts from.
  const [stood, setStood] = useState(() => restAngle(Math.max(0, landed), slices.length));
  // A pick with no slice leaves the wheel where it is.
  const stands = landed >= 0 ? restAngle(landed, slices.length) : spinning || last ? stood : 0;
  if (stands !== stood) setStood(stands);

  const turning = useRef<HTMLDivElement>(null);
  useWheelTurn(turning, {
    spinId: spinning ? live?.spin?.id : undefined,
    elapsedMs,
    from: stands,
    position,
    count: slices.length,
    land: live?.spin?.land ?? 0,
  });

  // `name` alone holds the pick back while the wheel turns.
  const label =
    name !== undefined
      ? wheelStoppedOn(t, name)
      : spinning
        ? wheelSpinning(t)
        : wheelWithEntries(t, slices.length);

  return (
    <>
      {/* Not a button, so the space bar stays Next; W is the keyboard's way to spin. */}
      <div
        role={slices.length > 0 ? 'img' : undefined}
        aria-label={slices.length > 0 ? label : undefined}
        data-testid={LAYOUT_IDS.drawing}
        data-wheel-spin={spin ? true : undefined}
        className={styles.wheel}
        onClick={spin}
      >
        {slices.length > 0 ? (
          <>
            <div
              ref={turning}
              data-testid={IDS.turning}
              className={styles.turning}
              style={{ transform: `rotate(${stands}deg)` }}
            >
              <WheelSlices slices={slices} lit={landed} />
            </div>
            <svg className={styles.hub} viewBox={`-${WHEEL_RADIUS} -${WHEEL_RADIUS} 920 920`}>
              <circle className={styles.rim} r={WHEEL_RADIUS - 1} />
              <circle className={styles.axle} r={53} />
              <circle className={styles.pin} r={20} />
            </svg>
          </>
        ) : null}
      </div>
      {slices.length > 0 ? (
        <>
          <span data-testid={IDS.pointer} className={styles.pointer} aria-hidden="true" />
          <WheelResult
            count={live?.on ?? slices.length}
            spinning={spinning}
            name={name}
            earlier={live?.before ?? []}
          />
        </>
      ) : null}
    </>
  );
}
