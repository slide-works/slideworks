namespace SlideWorks.AcceptanceTests.Journeys.Support;

// Holds and drops one page's hub connection. Every client connects to /hubs/deck with WebSockets and skipNegotiation (D20),
// so no negotiate request is sent and the WebSocket connect is the thing to hold. An init script puts a stand-in in front of
// the page's WebSocket for /hubs/deck: while the hub is held, a new connect waits without opening the real socket until
// ReleaseAsync, and DropAsync closes the open socket from the page with a non-normal code, the way a dropped network looks,
// and holds the next connects, so SignalR stays in its reconnecting state until ReleaseAsync. Chromium's offline mode doesn't
// close an open WebSocket. Playwright's RouteWebSocketAsync is no use for a drop: SignalR closes a dropped socket again with
// no close code, and Playwright 1.62's .NET binding throws on a page-side close without a code, which takes the whole
// Playwright connection down. Set it up before the page navigates; a navigation starts a fresh page and ends the hold. Tests
// of the negotiated fallback force it themselves and don't use this.
public sealed class HeldHubConnect
{
    private static readonly TimeSpan TIMEOUT = TimeSpan.FromSeconds(15);

    // 4000: not a normal closure.
    private const int DROPPED = 4000;

    private const string STAND_IN =
        """
        (held) => {
          const Native = window.WebSocket;
          const hub = { held, asked: 0, open: [], waiting: [] };
          window.__hub = hub;
          const EVENTS = ['open', 'message', 'close', 'error'];
          class HubSocket extends EventTarget {
            static CONNECTING = 0;
            static OPEN = 1;
            static CLOSING = 2;
            static CLOSED = 3;
            constructor(url, protocols) {
              super();
              this._url = String(url);
              this._protocols = protocols;
              this._inner = null;
              this._closed = false;
              this._binaryType = 'blob';
              this._handlers = {};
              hub.asked += 1;
              if (hub.held) hub.waiting.push(this);
              else this._connect();
            }
            _connect() {
              const inner = new Native(this._url, this._protocols);
              inner.binaryType = this._binaryType;
              this._inner = inner;
              inner.addEventListener('open', () => hub.open.push(this));
              inner.addEventListener('close', () => { hub.open = hub.open.filter((s) => s !== this); });
              inner.addEventListener('open', () => this.dispatchEvent(new Event('open')));
              inner.addEventListener('error', () => this.dispatchEvent(new Event('error')));
              inner.addEventListener('message', (e) => this.dispatchEvent(new MessageEvent('message', { data: e.data })));
              inner.addEventListener('close', (e) => this.dispatchEvent(new CloseEvent('close', { code: e.code, reason: e.reason, wasClean: e.wasClean })));
            }
            send(data) { this._inner.send(data); }
            close(code, reason) {
              if (this._inner) { this._inner.close(code, reason); return; }
              if (this._closed) return;
              this._closed = true;
              hub.waiting = hub.waiting.filter((s) => s !== this);
              setTimeout(() => this.dispatchEvent(new CloseEvent('close', { code: 1006, wasClean: false })));
            }
            get readyState() { return this._inner ? this._inner.readyState : this._closed ? 3 : 0; }
            get url() { return this._url; }
            get protocol() { return this._inner ? this._inner.protocol : ''; }
            get extensions() { return this._inner ? this._inner.extensions : ''; }
            get bufferedAmount() { return this._inner ? this._inner.bufferedAmount : 0; }
            get binaryType() { return this._binaryType; }
            set binaryType(value) { this._binaryType = value; if (this._inner) this._inner.binaryType = value; }
          }
          for (const type of EVENTS) {
            Object.defineProperty(HubSocket.prototype, 'on' + type, {
              get() { return this._handlers[type] ?? null; },
              set(handler) {
                if (this._handlers[type]) this.removeEventListener(type, this._handlers[type]);
                this._handlers[type] = handler;
                if (handler) this.addEventListener(type, handler);
              },
            });
          }
          hub.release = () => {
            hub.held = false;
            const waiting = hub.waiting;
            hub.waiting = [];
            for (const socket of waiting) socket._connect();
          };
          hub.drop = (code) => {
            hub.held = true;
            const open = [...hub.open];
            for (const socket of open) socket._inner.close(code, 'dropped by the test');
            return open.length;
          };
          window.WebSocket = function (url, protocols) {
            return String(url).includes('/hubs/deck') ? new HubSocket(url, protocols) : new Native(url, protocols);
          };
          Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3, prototype: Native.prototype });
        }
        """;

    private readonly IPage _page;

    private HeldHubConnect(IPage page)
    {
        _page = page;
    }

    // Starts letting connects through. With held, the page's first connect waits for ReleaseAsync.
    public static async Task<HeldHubConnect> RouteAsync(IPage page, bool held = false)
    {
        await page.AddInitScriptAsync($"({STAND_IN})({(held ? "true" : "false")})");
        return new HeldHubConnect(page);
    }

    // Closes the page's open hub WebSocket and holds its reconnect until ReleaseAsync. Returns how many it closed.
    public Task<int> DropAsync() => _page.EvaluateAsync<int>("(code) => window.__hub.drop(code)", DROPPED);

    // Lets every held connect open, and every later one.
    public Task ReleaseAsync() => _page.EvaluateAsync("() => window.__hub.release()");

    // Completes once the page has tried to open its {count}th hub WebSocket, held or not.
    public Task AskedAsync(int count) =>
        _page.WaitForFunctionAsync("(count) => window.__hub.asked >= count", count, new() { Timeout = (float)TIMEOUT.TotalMilliseconds });
}
