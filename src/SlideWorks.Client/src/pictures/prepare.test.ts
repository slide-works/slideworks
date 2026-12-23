import { describe, expect, it } from 'vitest';
import type { LookView } from '../api/types';
import type { Checker } from './check';
import { prepare } from './prepare';
import type { PictureKindName } from './types';
import type { LoadedKind } from './kinds';

const fileOf = (content: unknown) => ({ text: () => Promise.resolve(JSON.stringify(content)) });
const written = (data: unknown) => ({
  kind: 'api',
  slot: 'image',
  data,
  look: { marker: true } as unknown as LookView,
});
const kindsWith = (check: (data: unknown, c: Checker) => unknown) =>
  ({
    api: () => Promise.resolve({ kind: { name: 'api', check, Draw: () => null } as LoadedKind }),
  }) as unknown as Record<PictureKindName, () => Promise<{ kind: LoadedKind }>>;

describe('prepare', () => {
  it('prepare_WhenTheCheckChangesTheData_ShouldHandOnWhatTheCheckReturned', async () => {
    const kinds = kindsWith((data) => ({ ...(data as object), filled: 'by the check' }));

    const result = await prepare(fileOf(written({ given: 1 })), new Map(), kinds);

    expect(result).toMatchObject({
      phase: 'drawing',
      prepared: { data: { given: 1, filled: 'by the check' } },
    });
  });

  it('prepare_WhenTheCheckReturnsNothingAndReportsNothing_ShouldFail', async () => {
    const result = await prepare(
      fileOf(written({})),
      new Map(),
      kindsWith(() => undefined),
    );

    expect(result).toEqual({ phase: 'failed', error: 'data: could not be read' });
  });

  it('prepare_WhenTheCheckReportsAnError_ShouldFailWithItEvenIfItReturnsData', async () => {
    const kinds = kindsWith((data, c) => {
      c.fail('data.x', 'wrong');
      return data;
    });

    const result = await prepare(fileOf(written({})), new Map(), kinds);

    expect(result).toEqual({ phase: 'failed', error: 'data.x: wrong' });
  });

  it('prepare_WhenTheCheckThrowsAfterReporting_ShouldKeepWhatItReported', async () => {
    const kinds = kindsWith((_data, c) => {
      c.fail('data.x', 'wrong');
      throw new Error('boom');
    });

    const result = await prepare(fileOf(written({})), new Map(), kinds);

    expect(result).toEqual({ phase: 'failed', error: 'data.x: wrong\ndata: boom' });
  });

  it('prepare_WhenTheCheckThrowsAStringOrNothing_ShouldShowItsTextAndNotThrow', async () => {
    const asString = kindsWith(() => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error
      throw 'no rows';
    });
    const asNothing = kindsWith(() => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error
      throw undefined;
    });

    expect(await prepare(fileOf(written({})), new Map(), asString)).toEqual({
      phase: 'failed',
      error: 'data: no rows',
    });
    expect(await prepare(fileOf(written({})), new Map(), asNothing)).toEqual({
      phase: 'failed',
      error: 'data: undefined',
    });
  });
});
