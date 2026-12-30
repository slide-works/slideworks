// The countdown strip's one line on the phone remote (SW-614 C6), and the same said aloud. English only, as the
// presenter's screens are.
import { clockText } from '../clockText';
import type { CountdownPhase } from '../types';

export type StripLineWords = {
  text: string;
  // For a screen reader: the time in words, as digits are read badly.
  spoken: string;
};

const unit = (n: number, name: string) => n > 0 && `${n} ${name}${n === 1 ? '' : 's'}`;

function timeWords(seconds: number): string {
  const words = [
    unit(Math.floor(seconds / 3600), 'hour'),
    unit(Math.floor(seconds / 60) % 60, 'minute'),
    unit(seconds % 60, 'second'),
  ].filter(Boolean);
  return words.join(' ') || '0 seconds';
}

export function stripLine(phase: CountdownPhase, leftMs: number): StripLineWords {
  const seconds = Math.ceil(leftMs / 1000);
  const digits = clockText(seconds);
  const words = timeWords(seconds);
  const line = (text: string, spoken: string) => ({
    text: `Countdown · ${text}`,
    spoken: `Countdown, ${spoken}`,
  });
  switch (phase) {
    case 'ready':
      return line(`ready, ${digits}`, `ready, ${words}`);
    case 'running':
    case 'last':
      return line(`${digits} left`, `${words} left`);
    case 'paused':
      return line(`paused at ${digits}`, `paused at ${words}`);
    case 'up':
      return line('time’s up', 'time’s up');
  }
}
