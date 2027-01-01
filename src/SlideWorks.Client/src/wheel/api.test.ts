import { afterEach, describe, expect, it, vi } from 'vitest';
import { spinWheel } from './api';
import type { Wheel } from './types';

const WHEEL: Wheel = { key: 'k 1', total: 2, on: 2, off: [], before: [] };

afterEach(() => vi.unstubAllGlobals());

describe('spinWheel', () => {
  it('posts what the last answer held and gives back the wheel', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json(WHEEL));
    vi.stubGlobal('fetch', fetch);
    const body = { off: [1], picked: [1], last: { index: 0, name: 'Ben' }, before: ['Noor'] };

    await expect(spinWheel('deck/1', 'k 1', body)).resolves.toEqual(WHEEL);

    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('/api/decks/deck%2F1/wheels/k%201/spin');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual(body);
  });

  it('rejects when the deck no longer has the wheel', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({ error: 'That wheel is no longer in this deck' }, { status: 404 }),
    );

    await expect(
      spinWheel('d', 'k', { off: [], picked: [], last: null, before: [] }),
    ).rejects.toThrow('That wheel is no longer in this deck');
  });
});
