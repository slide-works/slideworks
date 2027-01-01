import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../api/client';
import { quickOpenControl } from '../../test-support/fixtures/quickOpenStates';
import type { OpenResponseControlView } from '../types';
import { useOpenResponseSource } from './useOpenResponseControl';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../api/client', async (original) => ({
  ...(await original<typeof import('../../api/client')>()),
  api: { get: vi.fn(), post: vi.fn() },
}));

// A connection that is up and whose watch is accepted.
const connection = {
  on: () => () => undefined,
  invoke: () => Promise.resolve(),
  onUp: (up: () => void) => {
    up();
    return () => undefined;
  },
};
vi.mock('../../realtime/useDeckConnection', () => ({ useDeckConnection: () => connection }));

let root: Root;
let source: ReturnType<typeof useOpenResponseSource>;
const report = (next: typeof source) => {
  source = next;
};

function Reader() {
  const next = useOpenResponseSource('deck-1', 8);
  useEffect(() => report(next));
  return null;
}

const render = () => act(async () => root.render(createElement(Reader)));

beforeEach(() => {
  vi.resetAllMocks();
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(async () => root.unmount());
});

describe("a quick word cloud's view", () => {
  const first = quickOpenControl('cloud', 'closed');
  const second = quickOpenControl('cloud', 'newRound');

  it('is not replaced by a late answer for an earlier round', async () => {
    vi.mocked(api.get).mockResolvedValue(second);
    await render();
    expect(source.quick.control?.number).toBe(2);

    await act(async () => source.quick.arrive(8, first));

    expect(source.quick.control?.number).toBe(2);
  });

  it('that is dismissed does not overtake a read of the next one on its way', async () => {
    let answer!: (view: OpenResponseControlView) => void;
    vi.mocked(api.get).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await render();

    await act(async () => source.quick.arrive(8, quickOpenControl('cloud', 'dismissed')));
    const next = { ...first, quick: { ...first.quick!, id: 'the-next-one' } };
    await act(async () => answer(next));

    expect(source.quick.control?.quick.id).toBe('the-next-one');
  });
});
