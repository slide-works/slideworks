import type { CaptionsController, CaptionsSnapshot } from './types';

const SNAPSHOT: CaptionsSnapshot = {
  state: 'off',
  pausedBy: null,
  listening: ['en'],
  heard: [],
  ticker: null,
  queued: 0,
  keepTranscript: false,
  mic: 'unknown',
  error: null,
};

// TODO: the real controller (engine, SendCaption queue, SetCaptions over the session's hub lease).
export function useStubCaptionsController(): CaptionsController {
  return stubCaptionsController;
}

const stubCaptionsController: CaptionsController = {
  snapshot: () => SNAPSHOT,
  subscribe: () => () => undefined,
  start: () => Promise.resolve(),
  pause: () => Promise.resolve(),
  resume: () => Promise.resolve(),
  stop: () => Promise.resolve(),
  setListening: () => undefined,
  setKeepTranscript: () => undefined,
};
