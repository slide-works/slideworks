// The bridge between the guest page in the app's WebView and the app (contracts C7 and C13). Messages are JSON strings in
// both directions; the parsers read a string or an already-decoded value and answer null for anything that is not one
// of these messages. No user text.
import { parseRelayedEvent, type RelayedEvent } from '../realtime/relayedEvent';

// The three hub calls `useAudience` makes; the relay refuses any other.
export const RELAY_METHODS = ['JoinAudience', 'SetLanguage', 'WatchPoll'] as const;
export type RelayMethod = (typeof RELAY_METHODS)[number];

// Relay-only error codes (C13).
export const RELAY_REFUSED = 'relay_refused';
export const RELAY_GONE = 'relay_gone';

export type ListenStatus = 'off' | 'listening' | 'paused' | 'pausedHeadphones' | 'noVoice';

export type ListenState = {
  type: 'listenState';
  status: ListenStatus;
  readingSeq: number | null;
  nextSeq: number | null;
  skipped: number;
  skippedAt: number | null;
};

// What the page is showing (C7): two panes, one column, or the phone turned sideways filling the screen.
export const GUEST_PAGE_LAYOUTS = ['two', 'one', 'full'] as const;
export type GuestPageLayout = (typeof GUEST_PAGE_LAYOUTS)[number];

// Page to app.
export type GuestToApp =
  | { type: 'guestReady'; code: string; language: string | null; showsListen: boolean }
  | { type: 'language'; language: string | null; showsListen: boolean }
  | { type: 'guestLayout'; layout: GuestPageLayout }
  | { type: 'listenTapped' }
  | { type: 'stopTapped' }
  | { type: 'hub.start'; gen: number; id: number }
  | { type: 'hub.invoke'; gen: number; id: number; method: RelayMethod; args: unknown[] }
  | { type: 'hub.send'; gen: number; method: RelayMethod; args: unknown[] }
  | { type: 'hub.stop'; gen: number };

// App to page. hub.result carries the hub's error text as SignalR gives it (`HubException: <code>`) when ok is false.
export type AppToGuest =
  | ListenState
  | { type: 'hub.started'; gen: number; id: number }
  | { type: 'hub.startFailed'; gen: number; id: number; message: string }
  | { type: 'hub.result'; gen: number; id: number; ok: true; value: unknown }
  | { type: 'hub.result'; gen: number; id: number; ok: false; message: string }
  | { type: 'hub.event'; gen: number; method: 'audienceEvent'; args: [RelayedEvent] }
  | { type: 'hub.reconnecting'; gen: number }
  | { type: 'hub.reconnected'; gen: number }
  | { type: 'hub.closed'; gen: number; message: string | null };

// What the app injects before content loads, and the page checks (with window.ReactNativeWebView) to use the bridge.
export const BRIDGE_FLAG = { bridge: 1 } as const;

export function bridgeAvailable(win: {
  slideWorksApp?: { bridge?: unknown };
  ReactNativeWebView?: unknown;
}): boolean {
  return win.slideWorksApp?.bridge === 1 && win.ReactNativeWebView !== undefined;
}

type Obj = Record<string, unknown>;

function decode(data: unknown): Obj | null {
  let value = data;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Obj)
    : null;
}

// A page picks a random 32-bit number per load, signed or unsigned.
const isGen = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= -(2 ** 31) && v < 2 ** 32;
const isId = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const isMethod = (v: unknown): v is RelayMethod =>
  (RELAY_METHODS as readonly unknown[]).includes(v);
const isPageLayout = (v: unknown): v is GuestPageLayout =>
  (GUEST_PAGE_LAYOUTS as readonly unknown[]).includes(v);
const isStringOrNull = (v: unknown): v is string | null => v === null || typeof v === 'string';
const isNumberOrNull = (v: unknown): v is number | null =>
  v === null || (typeof v === 'number' && Number.isFinite(v));

export function parseFromPage(data: unknown): GuestToApp | null {
  const m = decode(data);
  if (m === null) return null;
  switch (m.type) {
    case 'guestReady':
      return typeof m.code === 'string' &&
        isStringOrNull(m.language) &&
        typeof m.showsListen === 'boolean'
        ? { type: m.type, code: m.code, language: m.language, showsListen: m.showsListen }
        : null;
    case 'language':
      return isStringOrNull(m.language) && typeof m.showsListen === 'boolean'
        ? { type: m.type, language: m.language, showsListen: m.showsListen }
        : null;
    case 'guestLayout':
      return isPageLayout(m.layout) ? { type: m.type, layout: m.layout } : null;
    case 'listenTapped':
    case 'stopTapped':
      return { type: m.type };
    case 'hub.start':
      return isGen(m.gen) && isId(m.id) ? { type: m.type, gen: m.gen, id: m.id } : null;
    case 'hub.invoke':
      return isGen(m.gen) && isId(m.id) && isMethod(m.method) && Array.isArray(m.args)
        ? { type: m.type, gen: m.gen, id: m.id, method: m.method, args: m.args }
        : null;
    case 'hub.send':
      return isGen(m.gen) && isMethod(m.method) && Array.isArray(m.args)
        ? { type: m.type, gen: m.gen, method: m.method, args: m.args }
        : null;
    case 'hub.stop':
      return isGen(m.gen) ? { type: m.type, gen: m.gen } : null;
    default:
      return null;
  }
}

const LISTEN_STATUSES: readonly unknown[] = [
  'off',
  'listening',
  'paused',
  'pausedHeadphones',
  'noVoice',
];

export function parseFromApp(data: unknown): AppToGuest | null {
  const m = decode(data);
  if (m === null) return null;
  switch (m.type) {
    case 'listenState':
      return LISTEN_STATUSES.includes(m.status) &&
        isNumberOrNull(m.readingSeq) &&
        isNumberOrNull(m.nextSeq) &&
        typeof m.skipped === 'number' &&
        Number.isFinite(m.skipped) &&
        isNumberOrNull(m.skippedAt)
        ? {
            type: m.type,
            status: m.status as ListenStatus,
            readingSeq: m.readingSeq,
            nextSeq: m.nextSeq,
            skipped: m.skipped,
            skippedAt: m.skippedAt,
          }
        : null;
    case 'hub.started':
      return isGen(m.gen) && isId(m.id) ? { type: m.type, gen: m.gen, id: m.id } : null;
    case 'hub.startFailed':
      return isGen(m.gen) && isId(m.id) && typeof m.message === 'string'
        ? { type: m.type, gen: m.gen, id: m.id, message: m.message }
        : null;
    case 'hub.result':
      if (!isGen(m.gen) || !isId(m.id)) return null;
      if (m.ok === true) return { type: m.type, gen: m.gen, id: m.id, ok: true, value: m.value };
      return m.ok === false && typeof m.message === 'string'
        ? { type: m.type, gen: m.gen, id: m.id, ok: false, message: m.message }
        : null;
    case 'hub.event': {
      if (
        !isGen(m.gen) ||
        m.method !== 'audienceEvent' ||
        !Array.isArray(m.args) ||
        m.args.length !== 1
      ) {
        return null;
      }
      const event = parseRelayedEvent(m.args[0]);
      return event === null ? null : { type: m.type, gen: m.gen, method: m.method, args: [event] };
    }
    case 'hub.reconnecting':
    case 'hub.reconnected':
      return isGen(m.gen) ? { type: m.type, gen: m.gen } : null;
    case 'hub.closed':
      return isGen(m.gen) && isStringOrNull(m.message)
        ? { type: m.type, gen: m.gen, message: m.message }
        : null;
    default:
      return null;
  }
}
