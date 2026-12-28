// SW-614's countdown samples (C2, C3) as typed fixtures, built from src/contracts/screens/countdown.json. Each call
// returns a fresh copy. A countdown is as it was sent: its clock has no receivedAt, which the client stamps as it
// arrives (countdown/received.ts), so a test that hands one straight to a screen stamps it with receivedCountdown.
import countdownJson from '@contracts/screens/countdown.json' with { type: 'json' };
import type {
  Countdown,
  CountdownRequest,
  CountdownResume,
  SlideTimer,
} from '../../countdown/types';
import type { PresentationResume, PresentationUpdate } from '../../presentation/types';
import type { JsonView, Widen } from './widen';

type Sent = Omit<Countdown, 'clock'> & {
  clock?: Omit<NonNullable<Countdown['clock']>, 'receivedAt'>;
};
type GuestSent = Sent & { here: boolean };

const SAMPLE = countdownJson satisfies {
  slide: Widen<SlideTimer>;
  presentation: Record<'ready' | 'running' | 'paused' | 'up', Widen<Sent>>;
  opening: Widen<PresentationUpdate>;
  resume: JsonView<PresentationResume> | Widen<PresentationResume>;
  audience: Record<
    'readyHere' | 'runningHere' | 'pausedElsewhere' | 'upElsewhere',
    Widen<GuestSent>
  >;
  audienceTimer: Widen<SlideTimer>;
  request: Widen<CountdownRequest>;
};

// The samples' server moment, and the slide's key.
const NOW = SAMPLE.presentation.running.clock.now;
export const COUNTDOWN_KEY = SAMPLE.slide.key;

const copy = <T>(sample: unknown) => structuredClone(sample) as T;
// A clock is typed as the client holds it, so a screen takes a fixture as it is; see the note above.
const countdownOf = (sample: unknown) => copy<Countdown>(sample);
const guestOf = (sample: unknown) => copy<Countdown & { here: boolean }>(sample);

// The timer on the slide of the samples, as a presenter and as a guest get it.
export const slideTimer = () => copy<SlideTimer>(SAMPLE.slide);
export const guestSlideTimer = () => copy<SlideTimer>(SAMPLE.audienceTimer);

export const readyCountdown = () => countdownOf(SAMPLE.presentation.ready);
export const runningCountdown = () => countdownOf(SAMPLE.presentation.running);
export const pausedCountdown = () => countdownOf(SAMPLE.presentation.paused);
export const upCountdown = () => countdownOf(SAMPLE.presentation.up);

export const readyHere = () => guestOf(SAMPLE.audience.readyHere);
export const runningHere = () => guestOf(SAMPLE.audience.runningHere);
export const pausedElsewhere = () => guestOf(SAMPLE.audience.pausedElsewhere);
export const upElsewhere = () => guestOf(SAMPLE.audience.upElsewhere);

export const countdownOpening = () => copy<PresentationUpdate>(SAMPLE.opening);
export const countdownResume = () => copy<CountdownResume>(SAMPLE.resume.countdown);
export const countdownRequest = () => copy<CountdownRequest>(SAMPLE.request);

// The presenter's countdown with this much left, 0 or less being time's up.
export function runningWith(leftMs: number, over: Partial<Countdown> = {}): Countdown {
  const running = runningCountdown();
  return {
    ...running,
    clock: { ...running.clock!, closesAt: NOW + leftMs },
    ...over,
  };
}

export const pausedWith = (leftMs: number, over: Partial<Countdown> = {}): Countdown => ({
  ...pausedCountdown(),
  leftMs,
  ...over,
});

export const readyWith = (leftMs: number, over: Partial<Countdown> = {}): Countdown => ({
  ...readyCountdown(),
  limitMs: leftMs,
  leftMs,
  ...over,
});

// The same for a guest: here says whether the slide on screen is the countdown's own.
export function guestRunningWith(leftMs: number, here = true): Countdown & { here: boolean } {
  const running = runningHere();
  return { ...running, here, clock: { ...running.clock!, closesAt: NOW + leftMs } };
}

export const guestPausedWith = (leftMs: number, here = true): Countdown & { here: boolean } => ({
  ...pausedElsewhere(),
  here,
  leftMs,
});
