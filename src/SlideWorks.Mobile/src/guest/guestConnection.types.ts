// The app's one hub connection per guest (contract C10). Type only: the connection is built elsewhere, and the guest
// page in the WebView has no hub connection of its own (C13).
import type { JoinSummary } from '@slideworks/core/guest';
import type { RelayMethod } from '@slideworks/core/liveSpeech/guestBridge';
import type { RelayedEvent } from '@slideworks/core/realtime/relayedEvent';
import type { AudienceStateSummary } from '@slideworks/core/realtime/shapes';

export type GuestConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'closed';

// Every hub call goes through one queue, in order. After a reconnect the order is JoinAudience, SetLanguage (the last
// language the page relayed), SetListening(true) when listening; after every relayed JoinAudience or SetLanguage
// SetListening(true) is queued again when listening, so the last call after any join is SetListening.
export type GuestConnection = {
  status: GuestConnectionStatus;
  view: JoinSummary | null;
  join(code: string): Promise<AudienceStateSummary>;
  invoke(method: RelayMethod, args: unknown[]): Promise<unknown>;
  send(method: RelayMethod, args: unknown[]): Promise<void>;
  setLanguage(language: string): Promise<AudienceStateSummary>;
  setListening(listening: boolean): Promise<void>;
  onEvent(cb: (e: RelayedEvent) => void): () => void;
  onStatus(cb: (status: GuestConnectionStatus) => void): () => void;
};
