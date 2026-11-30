import {
  HttpTransportType,
  HubConnectionBuilder,
  LogLevel,
  type HubConnection,
  type HubConnectionState,
  type IHttpConnectionOptions,
} from '@microsoft/signalr';
import { platform } from '../platform';

// The server side is src/SlideWorks.WebApi/Realtime/DeckHub.cs.
export const DECK_HUB_PATH = '/hubs/deck';

// What proves who opens a hub connection (contract K3).
export type HubAuth =
  // The web: the browser sends the cookie on the same-origin negotiate request and WebSocket upgrade.
  | { kind: 'ambient' }
  // The app, signed in, to apiOrigin(). SignalR sends the secret as Authorization on negotiate and as the access_token
  // query on the WebSocket, which can't carry a header.
  | { kind: 'bearer'; secret: () => string | null }
  // The app, as a guest of that origin: the guest id rides as the guest query, which the hub reads like the header.
  | { kind: 'guest'; origin: string; guestId: () => string | null };

export type HubConnectionOptions = {
  auth: HubAuth;
  transport: HttpTransportType;
  // The delay before the next reconnect attempt, or null to stop retrying and close.
  nextRetryDelayMs: (previousRetryCount: number) => number | null;
};

// The slice of HubConnection the app uses. createHubConnection returns this, not a bare HubConnection, because it may
// have to try more than one real connection before one starts.
export type HubLink = Pick<
  HubConnection,
  | 'start'
  | 'stop'
  | 'invoke'
  | 'send'
  | 'on'
  | 'off'
  | 'onclose'
  | 'onreconnecting'
  | 'onreconnected'
> & {
  readonly state: HubConnectionState;
};

// Opens the hub WebSockets-first with skipNegotiation (D20): with several pods and no sticky sessions, the negotiate
// request and the connection would otherwise reach different pods, and a pod that never negotiated refuses the
// connection. If that attempt fails to start (a network that blocks WebSockets, say), start() tries again with the
// negotiated transports in options.transport, in SignalR's own order. Each start() begins with the WebSockets attempt, and
// a dropped connection reconnects on the transport it came up on.
export function createHubConnection(options: HubConnectionOptions): HubLink {
  const { url, connection } = target(options.auth, options.transport);
  const build = (connectionOptions: IHttpConnectionOptions) =>
    new HubConnectionBuilder()
      .withUrl(url, connectionOptions)
      .withAutomaticReconnect({
        nextRetryDelayInMilliseconds: ({ previousRetryCount }) =>
          options.nextRetryDelayMs(previousRetryCount),
      })
      .configureLogging(LogLevel.None)
      .build();
  const attempts: Array<() => HubConnection> = [];
  if (options.transport & HttpTransportType.WebSockets) {
    attempts.push(() =>
      build({ ...connection, transport: HttpTransportType.WebSockets, skipNegotiation: true }),
    );
  }
  attempts.push(() => build(connection));
  return new FallbackHubLink(attempts);
}

type Handler = Parameters<HubConnection['on']>[1];

class FallbackHubLink implements HubLink {
  // The connection being started or already up: callers' on/off/state/stop go to it from the moment its start begins, so
  // a handler registered while startup is pending reaches whichever attempt connects.
  private current: HubConnection | undefined;
  private generation = 0;
  private starting: Promise<void> | undefined;
  private readonly methods: Array<[string, Handler]> = [];
  private readonly lifecycle: Array<['onclose' | 'onreconnecting' | 'onreconnected', Handler]> = [];

  constructor(private readonly attempts: ReadonlyArray<() => HubConnection>) {}

  get state(): HubConnectionState {
    return this.current?.state ?? ('Disconnected' as HubConnectionState);
  }

  // Concurrent start() calls share one attempt. stop() supersedes the attempt in flight (a new generation): it stops
  // its own connection when it settles and never becomes current, so a stop() then start() leaves only the new one.
  start(): Promise<void> {
    if (this.starting) return this.starting;
    const generation = ++this.generation;
    const starting: Promise<void> = this.run(generation).finally(() => {
      if (this.starting === starting) this.starting = undefined;
    });
    this.starting = starting;
    return starting;
  }

  private async run(generation: number): Promise<void> {
    const superseded = () => generation !== this.generation;
    let failure: unknown;
    for (const attempt of this.attempts) {
      const connection = attempt();
      this.attach(connection);
      this.current = connection;
      try {
        await connection.start();
      } catch (error) {
        failure = error;
        if (this.current === connection) this.current = undefined;
        // stop() or a newer start() ended this attempt: the fallback must not start.
        if (superseded()) throw error;
        continue;
      }
      if (superseded()) {
        await connection.stop();
        return;
      }
      return;
    }
    throw failure;
  }

  async stop(): Promise<void> {
    this.generation++;
    this.starting = undefined;
    const connection = this.current;
    this.current = undefined;
    await connection?.stop();
  }

  invoke<T = unknown>(method: string, ...args: unknown[]): Promise<T> {
    return this.connected().invoke<T>(method, ...args);
  }

  send(method: string, ...args: unknown[]): Promise<void> {
    return this.connected().send(method, ...args);
  }

  on(method: string, handler: Handler): void {
    this.methods.push([method, handler]);
    this.current?.on(method, handler);
  }

  off(method: string, handler?: Handler): void {
    const kept = this.methods.filter(([m, h]) => m !== method || (handler && h !== handler));
    this.methods.splice(0, this.methods.length, ...kept);
    if (handler) this.current?.off(method, handler);
    else this.current?.off(method);
  }

  onclose(handler: (error?: Error) => void): void {
    this.lifecycle.push(['onclose', handler as Handler]);
    this.current?.onclose(handler);
  }

  onreconnecting(handler: (error?: Error) => void): void {
    this.lifecycle.push(['onreconnecting', handler as Handler]);
    this.current?.onreconnecting(handler);
  }

  onreconnected(handler: (connectionId?: string) => void): void {
    this.lifecycle.push(['onreconnected', handler as Handler]);
    this.current?.onreconnected(handler);
  }

  private connected(): HubConnection {
    if (!this.current) throw new Error('The hub connection is not started.');
    return this.current;
  }

  // Registers what callers asked for on a connection about to start, so whichever attempt connects has it all.
  private attach(connection: HubConnection): void {
    for (const [method, handler] of this.methods) connection.on(method, handler);
    for (const [name, handler] of this.lifecycle) connection[name](handler as never);
  }
}

function target(
  auth: HubAuth,
  transport: HttpTransportType,
): { url: string; connection: IHttpConnectionOptions } {
  switch (auth.kind) {
    case 'ambient':
      return { url: DECK_HUB_PATH, connection: { transport } };
    case 'bearer':
      return {
        url: platform().apiOrigin() + DECK_HUB_PATH,
        // SignalR adds no Authorization header for an empty token.
        connection: { transport, accessTokenFactory: () => auth.secret() ?? '' },
      };
    case 'guest': {
      const id = auth.guestId();
      const query = id === null ? '' : `?guest=${encodeURIComponent(id)}`;
      return { url: auth.origin + DECK_HUB_PATH + query, connection: { transport } };
    }
  }
}
