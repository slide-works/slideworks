import { HEAD_LENGTH, LOOP_HEIGHT, LOOP_WIDTH } from './layout';

const HEAD_HALF = 6.4;

// The line of a message, stopping where its head starts: a filled head covers the line's end, an open one does not.
export function linePath(
  m: { y: number; fromX: number; toX: number; self: boolean },
  filled: boolean,
): string {
  if (m.self) {
    const out = m.fromX + LOOP_WIDTH;
    const back = m.toX + (filled ? HEAD_LENGTH - 2 : 0);
    return `M${m.fromX} ${m.y}H${out}V${m.y + LOOP_HEIGHT}H${back}`;
  }
  const dir = Math.sign(m.toX - m.fromX);
  return `M${m.fromX} ${m.y}H${m.toX - (filled ? dir * (HEAD_LENGTH - 2) : 0)}`;
}

// The head: its tip is on the lifeline's bar of the actor the message goes to. A filled triangle for a call and a reply,
// two strokes (open) for an async message.
export function headPath(
  m: { y: number; toX: number; fromX: number; self: boolean },
  filled: boolean,
): string {
  const dir = m.self ? -1 : Math.sign(m.toX - m.fromX);
  const y = m.self ? m.y + LOOP_HEIGHT : m.y;
  const base = m.toX - dir * HEAD_LENGTH;
  return filled
    ? `M${m.toX} ${y}L${base} ${y - HEAD_HALF}L${base} ${y + HEAD_HALF}Z`
    : `M${base} ${y - HEAD_HALF}L${m.toX} ${y}L${base} ${y + HEAD_HALF}`;
}
