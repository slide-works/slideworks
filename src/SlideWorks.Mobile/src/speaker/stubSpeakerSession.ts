import type { SpeakerSession } from './types';

const SESSION: SpeakerSession = {
  status: 'connecting',
  view: null,
  state: null,
  joinBar: false,
  bigScreen: false,
  move: () => undefined,
  timer: () => undefined,
  setJoinBar: () => Promise.resolve(),
  setBigScreen: () => Promise.resolve(),
  reading: [],
  hub: {
    invoke: () => Promise.reject(new Error('Not built yet')),
    onRejoined: () => () => undefined,
    rejoin: () => Promise.resolve(),
    slide: () => 1,
  },
  control: { mine: true, name: null, handedCaptions: false },
  takeControl: () => Promise.resolve(),
};

// TODO: the real session (one bearer hub connection: join, state, move, timer, look flags, readingIn, control).
export function useStubSpeakerSession(): SpeakerSession {
  return SESSION;
}
