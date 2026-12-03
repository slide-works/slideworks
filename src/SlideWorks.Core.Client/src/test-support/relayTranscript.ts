// The C13 relay transcript, as data: one conversation between the guest page, the app's native relay and the deck hub,
// replayed by the page side's tests against createRelayLink and by the native side's tests against a fake hub. Steps
// are in order. `page` and `app` steps are bridge messages (JSON on the wire); a `dropped` step is an app message
// native discards; `hub` steps are the calls native makes
// on its own hub connection, so the order of those is part of the contract (C10: after any join, SetListening last).
// Listening is on for the whole conversation.
import samples from '../../../contracts/screens/audience-events.json';
import type { AppToGuest, GuestToApp, RelayMethod } from '../liveSpeech/guestBridge';
import type { RelayedEvent } from '../realtime/relayedEvent';

export type RelayStep =
  | { from: 'page'; note: string; message: GuestToApp }
  | { from: 'app'; note: string; message: AppToGuest }
  // A message native has and drops (C13: results for a gen that is no longer current): it never reaches the page.
  | { from: 'dropped'; note: string; message: AppToGuest }
  | { from: 'hub'; note: string; call: { method: RelayMethod | 'SetListening'; args: unknown[] } }
  // What the page's relay link does on its own, with nothing on the bridge: the call it rejects, and with which code.
  | {
      from: 'local';
      note: string;
      rejects: { method: string; id?: number; code: 'relay_refused' | 'relay_gone' };
    };

export const RELAY_CODE = '482913';
export const GEN_FIRST = 1_234_567_890;
export const GEN_RELOADED = 987_654_321;

const event = (name: keyof typeof samples): RelayedEvent =>
  samples[name] as unknown as RelayedEvent;

const g = GEN_FIRST;
// The full state a join or SetLanguage answers with: every field must survive the relay.
export const JOINED_STATE = event('audienceState');
const joined = JOINED_STATE;

export const RELAY_TRANSCRIPT: readonly RelayStep[] = [
  { from: 'page', note: 'start', message: { type: 'hub.start', gen: g, id: 1 } },
  { from: 'app', note: 'started', message: { type: 'hub.started', gen: g, id: 1 } },
  {
    from: 'page',
    note: 'join',
    message: { type: 'hub.invoke', gen: g, id: 2, method: 'JoinAudience', args: [RELAY_CODE] },
  },
  { from: 'hub', note: 'native joins', call: { method: 'JoinAudience', args: [RELAY_CODE] } },
  {
    from: 'hub',
    note: 'native sets listening again',
    call: { method: 'SetListening', args: [RELAY_CODE, true] },
  },
  {
    from: 'app',
    note: 'join result',
    message: { type: 'hub.result', gen: g, id: 2, ok: true, value: joined },
  },
  {
    from: 'page',
    note: 'language',
    message: { type: 'hub.invoke', gen: g, id: 3, method: 'SetLanguage', args: [RELAY_CODE, 'th'] },
  },
  {
    from: 'hub',
    note: 'native sets the language',
    call: { method: 'SetLanguage', args: [RELAY_CODE, 'th'] },
  },
  {
    from: 'hub',
    note: 'native sets listening again',
    call: { method: 'SetListening', args: [RELAY_CODE, true] },
  },
  {
    from: 'app',
    note: 'language result',
    message: { type: 'hub.result', gen: g, id: 3, ok: true, value: joined },
  },
  ...(Object.keys(samples) as (keyof typeof samples)[]).map((name): RelayStep => ({
    from: 'app',
    note: `event ${name}`,
    message: { type: 'hub.event', gen: g, method: 'audienceEvent', args: [event(name)] },
  })),
  {
    from: 'page',
    note: 'send',
    message: { type: 'hub.send', gen: g, method: 'WatchPoll', args: [RELAY_CODE] },
  },
  {
    from: 'hub',
    note: 'native forwards the send',
    call: { method: 'WatchPoll', args: [RELAY_CODE] },
  },
  {
    from: 'local',
    note: 'a method that is not relayed is refused, nothing is sent',
    rejects: { method: 'SendCaption', code: 'relay_refused' },
  },
  { from: 'app', note: 'reconnecting', message: { type: 'hub.reconnecting', gen: g } },
  {
    from: 'hub',
    note: 'native restore: join',
    call: { method: 'JoinAudience', args: [RELAY_CODE] },
  },
  {
    from: 'hub',
    note: 'native restore: language',
    call: { method: 'SetLanguage', args: [RELAY_CODE, 'th'] },
  },
  {
    from: 'hub',
    note: 'native restore: listening',
    call: { method: 'SetListening', args: [RELAY_CODE, true] },
  },
  { from: 'app', note: 'reconnected', message: { type: 'hub.reconnected', gen: g } },
  {
    from: 'page',
    note: 'page rejoins',
    message: { type: 'hub.invoke', gen: g, id: 5, method: 'JoinAudience', args: [RELAY_CODE] },
  },
  { from: 'hub', note: 'native joins', call: { method: 'JoinAudience', args: [RELAY_CODE] } },
  {
    from: 'hub',
    note: 'native sets listening again',
    call: { method: 'SetListening', args: [RELAY_CODE, true] },
  },
  {
    from: 'app',
    note: 'rejoin result',
    message: { type: 'hub.result', gen: g, id: 5, ok: true, value: joined },
  },
  {
    from: 'page',
    note: 'late invoke',
    message: { type: 'hub.invoke', gen: g, id: 6, method: 'SetLanguage', args: [RELAY_CODE, 'ja'] },
  },
  {
    from: 'hub',
    note: 'native sets the language',
    call: { method: 'SetLanguage', args: [RELAY_CODE, 'ja'] },
  },
  {
    from: 'hub',
    note: 'native sets listening again',
    call: { method: 'SetListening', args: [RELAY_CODE, true] },
  },
  {
    from: 'page',
    note: 'reload: new gen',
    message: { type: 'hub.start', gen: GEN_RELOADED, id: 1 },
  },
  {
    from: 'app',
    note: 'started at once, replays nothing',
    message: { type: 'hub.started', gen: GEN_RELOADED, id: 1 },
  },
  {
    from: 'dropped',
    note: 'late result of the old gen: native drops it, the page never sees it',
    message: { type: 'hub.result', gen: g, id: 6, ok: true, value: joined },
  },
  {
    from: 'page',
    note: 'pending invoke on the new gen',
    message: {
      type: 'hub.invoke',
      gen: GEN_RELOADED,
      id: 2,
      method: 'WatchPoll',
      args: [RELAY_CODE],
    },
  },
  {
    from: 'app',
    note: 'native connection closed with a message',
    message: { type: 'hub.closed', gen: GEN_RELOADED, message: 'Connection closed.' },
  },
  {
    from: 'local',
    note: 'the pending invoke rejects',
    rejects: { method: 'WatchPoll', id: 2, code: 'relay_gone' },
  },
  { from: 'page', note: 'stop', message: { type: 'hub.stop', gen: GEN_RELOADED } },
  {
    from: 'app',
    note: 'page detached, native keeps its connection',
    message: { type: 'hub.closed', gen: GEN_RELOADED, message: null },
  },
];
