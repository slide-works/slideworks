import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { talk } from '../../test-support/fixtures/talkResults';
import { useTalk } from './useTalk';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../api/client', async (original) => ({
  ...(await original<typeof import('../../api/client')>()),
  api,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let seen: ReturnType<typeof useTalk>;

function Probe({ id }: { id: string | null }) {
  const result = useTalk('d1', id, () => undefined);
  // eslint-disable-next-line react-hooks/globals
  seen = result;
  return null;
}

it('asks for nothing without a talk, then counts each answer accepted', async () => {
  api.get.mockImplementation(() => Promise.resolve({ ...talk }));
  const root = createRoot(document.createElement('div'));

  await act(async () => root.render(<Probe id={null} />));
  expect(api.get).not.toHaveBeenCalled();
  expect(seen).toMatchObject({ state: 'loading', readAt: 0 });

  await act(async () => root.render(<Probe id="t1" />));
  expect(api.get).toHaveBeenCalledExactlyOnceWith('/api/decks/d1/results/t1');
  expect(seen).toMatchObject({ state: 'loaded', readAt: 1 });

  await act(async () => seen.retry());
  expect(seen).toMatchObject({ state: 'loaded', readAt: 2 });

  api.get.mockImplementation(() => Promise.reject(new TypeError('offline')));
  await act(async () => seen.retry());
  expect(api.get).toHaveBeenCalledTimes(3);
  expect(seen).toMatchObject({ state: 'loaded', readAt: 2 });
  await act(() => root.unmount());
});
