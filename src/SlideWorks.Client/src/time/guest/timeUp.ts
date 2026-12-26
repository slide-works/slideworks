import type { RoundClock } from '../types';

// Whether a clock has nothing left, for an answer that waited for the connection. useCountdown is for drawing.
export const timeUp = ({ closesAt, now, receivedAt }: RoundClock) =>
  closesAt - now - (performance.now() - receivedAt) <= 0;
