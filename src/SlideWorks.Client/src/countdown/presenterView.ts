// What the presenter's screens say about a countdown (C6), so the panel, the remote and the player can't differ.
// Pure: the caller ticks and hands in the phase and the time left. English only, as the presenter's screens are.
import { clockText, lengthText } from './clockText';
import type { Countdown, CountdownCommand, CountdownPhase, SlideTimer } from './types';

export type PresenterInput = {
  countdown?: Countdown | null;
  // Both from useCountdownPhase, and empty without a countdown.
  phase?: CountdownPhase | null;
  leftMs?: number | null;
  slides: readonly { number: number; timer?: SlideTimer }[];
  // The number of the slide on screen.
  slide: number;
};

export type PresenterButton = {
  command: CountdownCommand;
  // The slide the button is for, as SetCountdown takes it.
  key: string;
  label: string;
  enabled: boolean;
};

export type PresenterView = {
  chip: string;
  right: string;
  time: string;
  under: string;
  buttons: PresenterButton[];
  note?: string;
  // No big screen can play the chime of the countdown drawn here, which has not reached zero (C7).
  sound?: string;
  waiting?: { line: string; button: PresenterButton };
};

const MINUTE = 60_000;
const SOUND_BLOCKED = 'The big screen can’t play the chime yet. Click on it once.';

const button = (command: CountdownCommand, key: string, label: string, enabled = true) => ({
  command,
  key,
  label,
  enabled,
});

const takeMinute = (key: string, leftMs: number) =>
  button('subtract', key, '− 1 min', leftMs > MINUTE);
const addMinute = (key: string) => button('add', key, '+ 1 min');

const labelled = (label: string | undefined, rest: string) => (label ? `${label} · ${rest}` : rest);

const digits = (ms: number) => clockText(Math.ceil(ms / 1000));

// The words of the orange phase: minutes when it warns at whole minutes, else seconds.
function lastWords(warnMs: number): string {
  const [n, unit] = warnMs % MINUTE === 0 ? [warnMs / MINUTE, 'minute'] : [warnMs / 1000, 'second'];
  return n === 1 ? `Last ${unit}` : `Last ${n} ${unit}s`;
}

function chipOf(phase: CountdownPhase, warnMs: number): string {
  switch (phase) {
    case 'ready':
      return 'Ready';
    case 'running':
      return 'Running';
    case 'paused':
      return 'Paused';
    case 'last':
      return lastWords(warnMs);
    case 'up':
      return 'Time’s up';
  }
}

function buttonsOf(phase: CountdownPhase, key: string, leftMs: number): PresenterButton[] {
  const change = [takeMinute(key, leftMs), addMinute(key)];
  const reset = button('reset', key, 'Reset');
  switch (phase) {
    case 'ready':
      return [button('start', key, 'Start'), ...change];
    case 'running':
    case 'last':
      return [button('pause', key, 'Pause'), ...change, reset];
    case 'paused':
      return [button('start', key, 'Resume'), ...change, reset];
    case 'up':
      return [addMinute(key), reset, button('clear', key, 'Clear')];
  }
}

// The slide on screen has a timer and nothing of its own is counting yet.
function fromSlide(timer: SlideTimer, key: string): PresenterView {
  return {
    chip: 'Ready',
    right: labelled(timer.label, lengthText(timer.limitMs)),
    time: digits(timer.limitMs),
    under: 'from the slide',
    buttons: buttonsOf('ready', key, timer.limitMs),
  };
}

// Null means no panel. A slide on screen that isn't among the slides (deleted while live, or none loaded yet) still
// has the buttons of a countdown that has started, with nothing said about what the room sees.
export function presenterView({
  countdown,
  phase,
  leftMs,
  slides,
  slide,
}: PresenterInput): PresenterView | null {
  const showing = slides.find((s) => s.number === slide);
  const timer = showing?.timer;
  const here = countdown != null && countdown.key === timer?.key;

  // Another slide's countdown that has not started gives way to the slide on screen.
  if (!countdown || (!here && countdown.state === 'ready')) {
    return timer?.key ? fromSlide(timer, timer.key) : null;
  }

  const { key, label, setMs, limitMs, warnMs } = countdown;
  if (!key || setMs === undefined || !phase || leftMs == null) return null;

  const owner = here ? showing : slides.find((s) => s.timer?.key === key);
  const length = lengthText(setMs);
  const view: PresenterView = {
    chip: chipOf(phase, warnMs),
    right: labelled(label, !here && owner ? `on slide ${owner.number}` : length),
    time: digits(leftMs),
    under: phase === 'ready' && limitMs === setMs ? 'from the slide' : `of ${lengthText(limitMs)}`,
    buttons: buttonsOf(phase, key, leftMs),
  };

  if (showing && !here) view.note = 'The room doesn’t see it here';
  else if (here && phase === 'up') view.note = 'The room sees “Time’s up”';

  if (countdown.soundBlocked && phase !== 'up') view.sound = SOUND_BLOCKED;

  if (!here && timer?.key) {
    view.waiting = {
      line: `This slide has its own countdown, ${lengthText(timer.limitMs)}.`,
      button: button('replace', timer.key, `End ${label || 'the first'} and start it`),
    };
  }
  return view;
}
