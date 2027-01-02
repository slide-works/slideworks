import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

// Component tests can't reach the internet (SW-2190). The browser sends everything that isn't for this machine to a
// proxy in the test's own worker process, which answers nothing and throws an error that names the address. Playwright
// puts an uncaught error on the test that is running, so that test fails; one that arrives between two tests fails the
// run. A page.route can't do this: it misses a keepalive request that is sent while the page is left. An address that a
// test answers itself with page.route never gets here.
export type BrowserProxy = { server: string; bypass: string };

const THIS_MACHINE = 'localhost,127.0.0.1';

// The fixtures' made-up servers, such as the one their profile pictures are on. No real site can have a name under
// .example (RFC 2606), so a request to one is refused like any other, without failing the test.
const MADE_UP = /^(https?:\/\/)?[^/:]+\.example(:\d+)?(\/|$)/;

export async function outsideGuard(): Promise<BrowserProxy> {
  // The main process only lists the tests and starts the workers. Each worker loads the config again, and with it this.
  if (process.env.TEST_WORKER_INDEX === undefined) {
    return { server: 'http://127.0.0.1:9', bypass: THIS_MACHINE };
  }
  const server = createServer((request) => {
    request.socket.destroy();
    refuse(request.url ?? 'an unknown address');
  });
  // https and wss ask the proxy for a tunnel first.
  server.on('connect', (request, socket) => {
    socket.destroy();
    refuse(request.url ?? 'an unknown address');
  });
  await listening(server);
  // It must not keep a finished worker alive.
  server.unref();
  return {
    server: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    bypass: THIS_MACHINE,
  };
}

// Thrown on its own turn, so it reaches Playwright rather than the server's event handler.
function refuse(address: string) {
  if (MADE_UP.test(address)) return;
  setImmediate(() => {
    throw new Error(
      `A test tried to reach ${address}. Tests can't use the internet: answer the address with page.route.`,
    );
  });
}

function listening(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
}
