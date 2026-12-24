import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { lookStyle } from '../../../look/lookStyle';
import { lookViewOf } from '../../../test-support/fixtures/lookViewOf';
import type { PictureKind } from '../../types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export type Natural = { width: number; height: number } | 'broken';

// Test support: draws a kind's Draw in jsdom, where an image's size is told by name (`shots`) instead of decoded, and
// resolves with what the drawing put on the page. The tone is light and the slot's size is given.
export async function drawn<Data>(
  kind: PictureKind<Data>,
  data: Data,
  size: { width: number; height: number },
  shots: Record<string, Natural>,
): Promise<HTMLElement> {
  const Original = globalThis.Image;
  class Stub {
    naturalWidth = 0;
    naturalHeight = 0;
    onload: (() => void) | undefined;
    onerror: (() => void) | undefined;
    set src(value: string) {
      const found = shots[value.replace('shot:', '')];
      queueMicrotask(() => {
        if (found === undefined || found === 'broken') this.onerror?.();
        else {
          this.naturalWidth = found.width;
          this.naturalHeight = found.height;
          this.onload?.();
        }
      });
    }
  }
  globalThis.Image = Stub as unknown as typeof Image;
  // jsdom has no font loading; the code window waits for its font.
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { load: () => Promise.resolve([]), ready: Promise.resolve(), check: () => true },
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () =>
      root.render(
        createElement(
          'div',
          { style: lookStyle(lookViewOf('talk', 'cobalt')) },
          createElement(kind.Draw, {
            data,
            ...size,
            tone: 'light',
            imageSrc: (name: string) => `shot:${name}`,
          }),
        ),
      ),
    );
    await act(async () => {
      await Promise.resolve();
    });
    return host;
  } finally {
    globalThis.Image = Original;
  }
}
