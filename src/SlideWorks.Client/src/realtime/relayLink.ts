import { HubConnectionState } from '@microsoft/signalr';
import type { HubLink } from '@slideworks/core/realtime/hub';
import {
  RELAY_GONE,
  RELAY_METHODS,
  RELAY_REFUSED,
  parseFromApp,
  type AppToGuest,
  type GuestToApp,
  type RelayMethod,
} from '@slideworks/core/liveSpeech/guestBridge';

// The page's hub link inside the app (C13). The WebView page opens no hub connection of its own: start, invoke and send go
// over the bridge to the app's one native connection, and its events and reconnects come back as messages. useAudience
// runs on this exactly as it does on the real link.
export type RelayWindow = {
  ReactNativeWebView: { postMessage(message: string): void };
  addEventListener(type: 'message', listener: (event: Event) => void): void;
  removeEventListener(type: 'message', listener: (event: Event) => void): void;
  document: {
    addEventListener(type: 'message', listener: (event: Event) => void): void;
    removeEventListener(type: 'message', listener: (event: Event) => void): void;
  };
};

export type RelayLinkOptions = {
  // The page's window. The app posts on window (Android) or document (iOS), as SpeakerViewPage reads it.
  win: RelayWindow;
  // Picks this page load's generation: a random 32-bit number.
  newGen?: () => number;
};

type Handler = (...args: unknown[]) => void;
type Pending = { resolve(value: unknown): void; reject(error: Error): void };

const randomGen = (): number => crypto.getRandomValues(new Uint32Array(1))[0];

const isRelayMethod = (method: string): method is RelayMethod =>
  (RELAY_METHODS as readonly string[]).includes(method);

class RelayLink {
  private readonly gen: number;
  private current: HubConnectionState = HubConnectionState.Disconnected;
  private nextId = 1;
  private starting: { id: number; promise: Promise<void>; pending: Pending } | undefined;
  private everStarted = false;
  private readonly invokes = new Map<number, Pending>();
  private readonly methods = new Map<string, Set<Handler>>();
  private readonly closeHandlers: Array<(error?: Error) => void> = [];
  private readonly reconnectingHandlers: Array<(error?: Error) => void> = [];
  private readonly reconnectedHandlers: Array<(connectionId?: string) => void> = [];
  private listening = false;

  constructor(
    private readonly win: RelayWindow,
    newGen: () => number,
  ) {
    this.gen = newGen();
  }

  get state(): HubConnectionState {
    return this.current;
  }

  start(): Promise<void> {
    if (this.starting) return this.starting.promise;
    if (this.current !== HubConnectionState.Disconnected)
      return Promise.reject(new Error('The hub connection is not in the Disconnected state.'));
    const id = this.nextId++;
    this.listen();
    this.everStarted = true;
    this.current = HubConnectionState.Connecting;
    let pending!: Pending;
    const promise = new Promise<void>((resolve, reject) => {
      pending = { resolve: () => resolve(), reject };
    });
    this.starting = { id, promise, pending };
    this.post({ type: 'hub.start', gen: this.gen, id });
    return promise;
  }

  stop(): Promise<void> {
    if (!this.everStarted) return Promise.resolve();
    this.post({ type: 'hub.stop', gen: this.gen });
    this.detach(new Error(RELAY_GONE));
    return Promise.resolve();
  }

  invoke<T = unknown>(method: string, ...args: unknown[]): Promise<T> {
    // Every invoke takes an id, a refused one too, so ids stay one count per page load.
    const id = this.nextId++;
    if (!isRelayMethod(method)) return Promise.reject(new Error(RELAY_REFUSED));
    if (
      this.current !== HubConnectionState.Connected &&
      this.current !== HubConnectionState.Reconnecting
    )
      return Promise.reject(new Error(RELAY_GONE));
    return new Promise<T>((resolve, reject) => {
      this.invokes.set(id, { resolve: resolve as (value: unknown) => void, reject });
      this.post({ type: 'hub.invoke', gen: this.gen, id, method, args });
    });
  }

  send(method: string, ...args: unknown[]): Promise<void> {
    if (!isRelayMethod(method)) return Promise.reject(new Error(RELAY_REFUSED));
    if (
      this.current !== HubConnectionState.Connected &&
      this.current !== HubConnectionState.Reconnecting
    )
      return Promise.reject(new Error(RELAY_GONE));
    this.post({ type: 'hub.send', gen: this.gen, method, args });
    return Promise.resolve();
  }

  on(method: string, handler: Handler): void {
    const handlers = this.methods.get(method) ?? new Set<Handler>();
    handlers.add(handler);
    this.methods.set(method, handlers);
  }

  off(method: string, handler?: Handler): void {
    if (handler) this.methods.get(method)?.delete(handler);
    else this.methods.delete(method);
  }

  onclose(handler: (error?: Error) => void): void {
    this.closeHandlers.push(handler);
  }

  onreconnecting(handler: (error?: Error) => void): void {
    this.reconnectingHandlers.push(handler);
  }

  onreconnected(handler: (connectionId?: string) => void): void {
    this.reconnectedHandlers.push(handler);
  }

  private post(message: GuestToApp): void {
    this.win.ReactNativeWebView.postMessage(JSON.stringify(message));
  }

  private readonly onMessage = (event: Event): void => {
    const message = parseFromApp((event as MessageEvent).data);
    if (message === null || !('gen' in message) || message.gen !== this.gen) return;
    this.handle(message);
  };

  private listen(): void {
    if (this.listening) return;
    this.listening = true;
    this.win.addEventListener('message', this.onMessage);
    this.win.document.addEventListener('message', this.onMessage);
  }

  private unlisten(): void {
    if (!this.listening) return;
    this.listening = false;
    this.win.removeEventListener('message', this.onMessage);
    this.win.document.removeEventListener('message', this.onMessage);
  }

  private handle(message: AppToGuest): void {
    switch (message.type) {
      case 'hub.started': {
        const starting = this.takeStart(message.id);
        if (!starting) return;
        this.current = HubConnectionState.Connected;
        starting.resolve(undefined);
        return;
      }
      case 'hub.startFailed': {
        const starting = this.takeStart(message.id);
        if (!starting) return;
        this.current = HubConnectionState.Disconnected;
        this.unlisten();
        starting.reject(new Error(message.message));
        return;
      }
      case 'hub.result': {
        const pending = this.invokes.get(message.id);
        if (!pending) return;
        this.invokes.delete(message.id);
        if (message.ok) pending.resolve(message.value);
        else pending.reject(new Error(message.message));
        return;
      }
      case 'hub.event':
        for (const handler of [...(this.methods.get(message.method) ?? [])])
          handler(...message.args);
        return;
      case 'hub.reconnecting':
        if (this.current !== HubConnectionState.Connected) return;
        this.current = HubConnectionState.Reconnecting;
        for (const handler of [...this.reconnectingHandlers]) handler();
        return;
      case 'hub.reconnected':
        if (this.current !== HubConnectionState.Reconnecting) return;
        this.current = HubConnectionState.Connected;
        for (const handler of [...this.reconnectedHandlers]) handler();
        return;
      case 'hub.closed': {
        if (this.current === HubConnectionState.Disconnected) return;
        const error = message.message === null ? undefined : new Error(message.message);
        this.detach(new Error(RELAY_GONE));
        for (const handler of [...this.closeHandlers]) handler(error);
        return;
      }
      default:
        return;
    }
  }

  private takeStart(id: number): Pending | undefined {
    if (this.starting?.id !== id) return undefined;
    const { pending } = this.starting;
    this.starting = undefined;
    return pending;
  }

  // The link is over: nothing more is heard, and every call still waiting is answered with the error.
  private detach(error: Error): void {
    this.current = HubConnectionState.Disconnected;
    this.unlisten();
    const starting = this.starting;
    this.starting = undefined;
    const waiting = [...this.invokes.values()];
    this.invokes.clear();
    starting?.pending.reject(error);
    for (const pending of waiting) pending.reject(error);
  }
}

export function createRelayLink(options: RelayLinkOptions): HubLink {
  return new RelayLink(options.win, options.newGen ?? randomGen) as unknown as HubLink;
}
