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

  it('shows nothing of the last key while the next one loads', async () => {
    await show('a', () => Promise.resolve('A'));

    await show('b', () => new Promise<never>(() => undefined));

    expect(seen.state).toBe('loading');
    expect(seen).not.toHaveProperty('value');
  });

  it('fails for a new key even when the last one had loaded', async () => {
    await show('a', () => Promise.resolve('A'));

    await show('b', () => Promise.reject(new TypeError('offline')));

    expect(seen).toMatchObject({ state: 'failed', status: null });
  });

  // Loads 'old', then retries with an answer the test gives when it wants to.
  async function retryHeld() {
    let resolve: (value: string) => void = () => undefined;
    let reject: (error: Error) => void = () => undefined;
    const answer = new Promise<string>((...settle) => ([resolve, reject] = settle));
    const read = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('old')
      .mockReturnValueOnce(answer);
    await show('a', read);
    await act(async () => seen.retry());
    expect(read).toHaveBeenCalledTimes(2);
    return { resolve, reject };
  }

  it('keeps the loaded value on retry until the new answer is there', async () => {
    const held = await retryHeld();
    expect(seen).toMatchObject({ state: 'loaded', value: 'old' });

    await act(async () => held.resolve('new'));

    expect(seen).toMatchObject({ state: 'loaded', value: 'new' });
  });

  it.each([401, 403, 404])('drops the loaded value when reading again gives %i', async (status) => {
    const held = await retryHeld();

    await act(async () => held.reject(new ApiError('No', status)));

    expect(seen).toMatchObject({ state: 'failed', status });
  });

  it.each([new ApiError('Broken', 500), new TypeError('offline')])(
    'keeps the loaded value when reading again fails with %o',
    async (error) => {
      const held = await retryHeld();

      await act(async () => held.reject(error));

      expect(seen).toMatchObject({ state: 'loaded', value: 'old' });
    },
  );

  it('goes back to loading on retry after a failure', async () => {
    const read = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockReturnValueOnce(new Promise<never>(() => undefined));
    await show('a', read);

    await act(async () => seen.retry());

    expect(seen.state).toBe('loading');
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
