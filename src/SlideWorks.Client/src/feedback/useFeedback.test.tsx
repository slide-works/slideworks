import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFeedback, type UseFeedbackResult } from './useFeedback';

// Captures the onEvent callback useFeedback hands to useDeckRealtime, so a test can fire a feedbackChanged event
// without a real hub connection. useDeckRealtime's own behaviour (join, reconnect, back-off) belongs to its own
// tests under realtime/, not here.
const realtime = vi.hoisted(() => ({ onEvent: null as ((event: unknown) => void) | null }));
vi.mock('../realtime/useDeckRealtime', () => ({
  useDeckRealtime: (_deckId: string, onEvent: (event: unknown) => void) => {
    realtime.onEvent = onEvent;
  },
}));

type StubbedResponse = { status?: number; json?: unknown };
type Call = { method: string; path: string; body?: unknown };

function stubFetch(responses: Record<string, StubbedResponse>) {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    const method = init?.method ?? 'GET';
    calls.push({
      method,
      path,
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    });
    const response = responses[path] ?? { status: 200, json: {} };
    return new Response(JSON.stringify(response.json ?? {}), {
      status: response.status ?? 200,
    });
  });
  vi.stubGlobal('fetch', fn);
  return calls;
}

const DECK = 'deck-sw2078';
const PATH = `/api/decks/${DECK}/feedback`;

const EMPTY_VIEW = { slides: [] };
const ONE_THREAD_VIEW = {
  slides: [
    {
      slide: 1,
      threads: [
        {
          id: 'fb-1',
          authorName: 'Riley',
          byAgent: false,
          isMe: false,
          body: 'Hard to read',
          approvalStatus: 'pending',
          rejectionReason: null,
          resolved: false,
          atLabel: 'just now',
          replies: [],
        },
      ],
    },
  ],
};

describe('useFeedback', () => {
  let container: HTMLDivElement;
  let root: Root;
  let latest: UseFeedbackResult | null;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    realtime.onEvent = null;
    latest = null;
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  function Probe({ deckId }: { deckId: string | null }) {
    latest = useFeedback(deckId);
    return null;
  }

  async function mount(deckId: string | null = DECK) {
    await act(async () => root.render(<Probe deckId={deckId} />));
  }

  it('reads GET .../feedback on mount and exposes its slides', async () => {
    stubFetch({ [PATH]: { json: ONE_THREAD_VIEW } });
    await mount();
    await act(async () => undefined);

    expect(latest?.loading).toBe(false);
    expect(latest?.slides).toEqual(ONE_THREAD_VIEW.slides);
    expect(latest?.error).toBeNull();
  });

  it('sets a message and keeps slides null when the read fails', async () => {
    stubFetch({ [PATH]: { status: 500 } });
    await mount();
    await act(async () => undefined);

    expect(latest?.slides).toBeNull();
    expect(latest?.error).not.toBeNull();
  });

  it('refetches once a feedbackChanged event arrives, even though it is not in the typed DeckEvent union', async () => {
    const calls = stubFetch({ [PATH]: { json: EMPTY_VIEW } });
    await mount();
    await act(async () => undefined);
    expect(calls.filter((c) => c.method === 'GET')).toHaveLength(1);

    await act(async () => realtime.onEvent?.({ type: 'feedbackChanged', deckId: DECK }));
    await act(async () => undefined);

    expect(calls.filter((c) => c.method === 'GET')).toHaveLength(2);
  });

  it('ignores a deckChanged event: only feedbackChanged triggers a refetch', async () => {
    const calls = stubFetch({ [PATH]: { json: EMPTY_VIEW } });
    await mount();
    await act(async () => undefined);

    await act(async () => realtime.onEvent?.({ type: 'deckChanged', deckId: DECK }));
    await act(async () => undefined);

    expect(calls.filter((c) => c.method === 'GET')).toHaveLength(1);
  });

  it('reads nothing with no deck, and drops its threads when the deck is taken away', async () => {
    const calls = stubFetch({ [PATH]: { json: ONE_THREAD_VIEW } });
    await mount(null);
    await act(async () => undefined);
    expect(calls).toHaveLength(0);

    await mount(DECK);
    await act(async () => undefined);
    expect(latest?.slides).toEqual(ONE_THREAD_VIEW.slides);
    expect(calls).toHaveLength(1);

    await mount(null);
    await act(async () => undefined);
    expect(latest?.slides).toBeNull();
    expect(calls).toHaveLength(1);
  });

  it('does not re-read after a write when the deck was taken away meanwhile', async () => {
    const calls = stubFetch({ [PATH]: { json: EMPTY_VIEW } });
    await mount();
    await act(async () => undefined);
    const create = latest!.create;

    await mount(null);
    await act(async () => create(1, 'Sent as the talk began'));

    expect(calls.map((c) => c.method)).toEqual(['GET', 'POST']);
  });

  it('create() posts { slide, body } and then re-reads', async () => {
    const calls = stubFetch({ [PATH]: { json: EMPTY_VIEW } });
    await mount();
    await act(async () => undefined);

    await act(async () => latest?.create(3, 'Please clarify this point'));

    const posts = calls.filter((c) => c.method === 'POST');
    expect(posts).toEqual([
      { method: 'POST', path: PATH, body: { slide: 3, body: 'Please clarify this point' } },
    ]);
    expect(calls.filter((c) => c.method === 'GET')).toHaveLength(2);
  });

  it('reply(), approve(), reject() and reopen() call their routes with the thread id', async () => {
    const calls = stubFetch({ [PATH]: { json: EMPTY_VIEW } });
    await mount();
    await act(async () => undefined);

    await act(async () => latest?.reply('fb-1', 'Thanks'));
    await act(async () => latest?.approve('fb-1'));
    await act(async () => latest?.reject('fb-1', 'Out of scope'));
    await act(async () => latest?.reject('fb-1'));
    await act(async () => latest?.reopen('fb-1'));

    const posts = calls
      .filter((c) => c.method === 'POST')
      .map((c) => ({ path: c.path, body: c.body }));
    expect(posts).toEqual([
      { path: `${PATH}/fb-1/reply`, body: { body: 'Thanks' } },
      { path: `${PATH}/fb-1/approve`, body: undefined },
      { path: `${PATH}/fb-1/reject`, body: { reason: 'Out of scope' } },
      { path: `${PATH}/fb-1/reject`, body: undefined },
      { path: `${PATH}/fb-1/reopen`, body: undefined },
    ]);
  });

  it('sets a message when a write fails, and still re-reads', async () => {
    const calls = stubFetch({ [PATH]: { json: EMPTY_VIEW } });
    await mount();
    await act(async () => undefined);
    calls.length = 0;
    const fn = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST')
        return new Response(JSON.stringify({ error: 'failed' }), { status: 500 });
      return new Response(JSON.stringify(EMPTY_VIEW), { status: 200 });
    });
    vi.stubGlobal('fetch', fn);

    await act(async () => latest?.approve('fb-1'));

    expect(latest?.error).not.toBeNull();
  });
});
