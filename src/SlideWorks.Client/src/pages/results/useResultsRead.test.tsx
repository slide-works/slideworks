import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { useResultsRead } from './useResultsRead';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let seen: ReturnType<typeof useResultsRead<string>>;

function Probe({ id, read }: { id: string; read: () => Promise<string> }) {
  const result = useResultsRead(id, read);
  // eslint-disable-next-line react-hooks/globals
  seen = result;
  return null;
}

const show = (id: string, read: () => Promise<string>) =>
  act(async () => root.render(<Probe id={id} read={read} />));

beforeEach(() => {
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(() => root.unmount());
});

describe('useResultsRead', () => {
  it('useResultsRead_WhenRefused_ShouldKeepTheStatus', async () => {
    await show('a', () =>
      Promise.reject(new ApiError('Admins only', 403, { code: 'Admins only' })),
    );

    expect(seen).toMatchObject({ state: 'failed', status: 403, message: 'Admins only' });
  });

  it('has no status when the server was not reached', async () => {
    await show('a', () => Promise.reject(new TypeError('Failed to fetch')));

    expect(seen).toMatchObject({
      state: 'failed',
      status: null,
      message: "Couldn't load the results.",
    });
  });

  it('says its own words for a refusal with none', async () => {
    await show('a', () => Promise.reject(new ApiError('Request failed (500)', 500)));

    expect(seen).toMatchObject({ status: 500, message: "Couldn't load the results." });
  });

  it('useResultsRead_WhenTheKeyChanges_ShouldDropTheLateAnswer', async () => {
    let answerFirst: (value: string) => void = () => undefined;
    const first = new Promise<string>((resolve) => (answerFirst = resolve));
    await show('a', () => first);
    await show('b', () => Promise.resolve('B'));
    expect(seen).toMatchObject({ state: 'loaded', value: 'B' });

    await act(async () => answerFirst('A'));

    expect(seen).toMatchObject({ state: 'loaded', value: 'B' });
  });

  it('reads again on retry', async () => {
    const read = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce('back');
    await show('a', read);

    await act(async () => seen.retry());

    expect(seen).toMatchObject({ state: 'loaded', value: 'back' });
    expect(read).toHaveBeenCalledTimes(2);
  });
});
