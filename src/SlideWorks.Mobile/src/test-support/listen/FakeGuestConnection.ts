import type { JoinSummary } from '@slideworks/core/guest';
import type { RelayMethod } from '@slideworks/core/liveSpeech/guestBridge';
import type { RelayedAudienceState, RelayedEvent } from '@slideworks/core/realtime/relayedEvent';
import type { GuestConnection, GuestConnectionStatus } from '../../guest/guestConnection.types';

// A GuestConnection for specs: it records every call in order and answers from what the test set.
export type FakeGuestConnection = GuestConnection & {
  readonly calls: { method: string; args: unknown[] }[];
  answers: { state: RelayedAudienceState | null };
  emit(event: RelayedEvent): void;
  setStatus(status: GuestConnectionStatus): void;
  setView(view: JoinSummary | null): void;
};

export function fakeGuestConnection(): FakeGuestConnection {
  const calls: FakeGuestConnection['calls'] = [];
  const eventListeners = new Set<(e: RelayedEvent) => void>();
  const statusListeners = new Set<(s: GuestConnectionStatus) => void>();
  let status: GuestConnectionStatus = 'live';
  let view: JoinSummary | null = null;
  const answers: FakeGuestConnection['answers'] = { state: null };
  const record = (method: string, args: unknown[]) => calls.push({ method, args });
  const state = () => {
    if (!answers.state) throw new Error('fakeGuestConnection: set answers.state first.');
    return Promise.resolve(answers.state);
  };
  return {
    calls,
    answers,
    get status() {
      return status;
    },
    get view() {
      return view;
    },
    join(code) {
      record('JoinAudience', [code]);
      return state();
    },
    invoke(method: RelayMethod, args) {
      record(method, args);
      return Promise.resolve(undefined);
    },
    send(method: RelayMethod, args) {
      record(method, args);
      return Promise.resolve();
    },
    setLanguage(language) {
      record('SetLanguage', [language]);
      return state();
    },
    setListening(listening) {
      record('SetListening', [listening]);
      return Promise.resolve();
    },
    onEvent(cb) {
      eventListeners.add(cb);
      return () => void eventListeners.delete(cb);
    },
    onStatus(cb) {
      statusListeners.add(cb);
      return () => void statusListeners.delete(cb);
    },
    emit(event) {
      for (const listener of [...eventListeners]) listener(event);
    },
    setStatus(next) {
      status = next;
      for (const listener of [...statusListeners]) listener(next);
    },
    setView(next) {
      view = next;
    },
  };
}
