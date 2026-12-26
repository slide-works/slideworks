import { useLayoutEffect, useRef, type PointerEvent } from 'react';
import { onPad, PAD_MAX, type PadPoint } from './padPoint';

// The outermost pixel of each side already counts as the end, so a tap on the very edge reaches it.
const EDGE = 1;

export type PadPointerOptions = {
  label: string;
  yFrom: 'top' | 'bottom';
  value: PadPoint | null;
  onChange(value: PadPoint | null): void;
  onDone(value: PadPoint): void;
  locked: boolean;
};

// The finger or mouse that is on the pad: where its drag started, and the spot last reported.
type Gesture = {
  pointer: number;
  type: string;
  start: PadPoint | null;
  last: PadPoint | null;
};

const same = (a: PadPoint | null, b: PadPoint | null) => a?.x === b?.x && a?.y === b?.y;

// A tap places and a drag moves, one pointer at a time. Returns the box to measure and the surface's handlers.
export function usePadPointer({
  label,
  yFrom,
  value,
  onChange,
  onDone,
  locked,
}: PadPointerOptions) {
  const box = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);

  // A drag is over, with nothing more to say, once the pad locks or is about something else.
  useLayoutEffect(() => {
    gesture.current = null;
  }, [locked, label]);

  const spot = ({ clientX, clientY }: PointerEvent): PadPoint => {
    // Both are in the viewport's pixels, so zoom doesn't matter.
    const { left, top, width, height } = box.current!.getBoundingClientRect();
    const along = (at: number, size: number) => onPad(((at - EDGE) / (size - 2 * EDGE)) * PAD_MAX);
    const fromTop = along(clientY - top, height);
    return {
      x: along(clientX - left, width),
      y: yFrom === 'top' ? fromTop : PAD_MAX - fromTop,
    };
  };

  const report = (held: Gesture, next: PadPoint | null) => {
    if (same(held.last, next)) return;
    held.last = next;
    onChange(next);
  };

  // The gesture of this event's pointer, if it has one.
  const heldBy = (event: PointerEvent) =>
    gesture.current?.pointer === event.pointerId ? gesture.current : null;

  const cancel = (event: PointerEvent) => {
    const held = heldBy(event);
    if (!held) return;
    gesture.current = null;
    report(held, held.start);
  };

  return {
    box,
    handlers: {
      onPointerDown(event: PointerEvent) {
        if (locked || event.button !== 0) return;
        // A second finger is ignored. A new first finger (or mouse) of the held one's kind means that one is gone,
        // though the browser never said so.
        const held = gesture.current;
        if (held && !(event.isPrimary && event.pointerType === held.type)) return;
        // No text selection or image drag under a mouse.
        event.preventDefault();
        // Captured by the surface, which stays through re-renders, whatever mark was under the finger.
        event.currentTarget.setPointerCapture(event.pointerId);
        const { pointerId: pointer, pointerType: type } = event;
        gesture.current = { pointer, type, start: value, last: value };
        report(gesture.current, spot(event));
      },
      onPointerMove(event: PointerEvent) {
        const held = heldBy(event);
        if (held) report(held, spot(event));
      },
      onPointerUp(event: PointerEvent) {
        const held = heldBy(event);
        if (!held) return;
        gesture.current = null;
        const end = spot(event);
        report(held, end);
        onDone(end);
      },
      onPointerCancel: cancel,
      // A capture that goes without a pointer up is a cancel. A child losing a touch's own capture bubbles here too.
      onLostPointerCapture(event: PointerEvent) {
        if (event.target === event.currentTarget) cancel(event);
      },
    },
  };
}
