import { englishT } from '@slideworks/core/i18n/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { fileContentPath, getFile } from './getFile';
import { getFileErrorText } from './texts';

afterEach(() => vi.unstubAllGlobals());

const answering = (response: Response) => {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(response);
  vi.stubGlobal('fetch', fetch);
  return fetch;
};

describe('getFile', () => {
  it('posts to the link route in the language path and gives its address', async () => {
    const fetch = answering(Response.json({ url: '/api/join/downloads/t1' }));

    await expect(getFile('482913', 'df_1', 'zh-Hant')).resolves.toBe('/api/join/downloads/t1');

    expect(fetch).toHaveBeenCalledTimes(1);
    const [path, init] = fetch.mock.calls[0]!;
    expect(path).toBe('/zh-hant/api/join/482913/files/df_1/link');
    expect(init?.method).toBe('POST');
  });

  it('throws the server’s refusal', async () => {
    answering(Response.json({ error: 'file_not_found', message: 'x' }, { status: 404 }));

    await expect(getFile('482913', 'df_1', null)).rejects.toMatchObject({
      status: 404,
      code: 'file_not_found',
    });
  });
});

describe('fileContentPath', () => {
  it('has no language segment for a phone with no language', () => {
    expect(fileContentPath('482913', 'df_1', null)).toBe('/api/join/482913/files/df_1/content');
  });
});

describe('getFileErrorText', () => {
  const refused = (status: number, code: string) => new ApiError(code, status, { code });
  const gone = 'That file is no longer available.';

  it.each([
    ['file_not_found', refused(404, 'file_not_found'), gone],
    ['no_session', refused(404, 'no_session'), gone],
    [
      'too_many_attempts',
      refused(429, 'too_many_attempts'),
      'Too many tries from this network right now. Wait a moment, then try again.',
    ],
    [
      'any other refusal',
      new ApiError('Request failed (500)', 500),
      'Something went wrong on our side. Try again in a moment.',
    ],
    [
      'no answer',
      new TypeError('Failed to fetch'),
      'Your phone couldn’t reach the talk. Check your connection, then try again.',
    ],
  ])('says what happened for %s', (_, failure, text) => {
    expect(getFileErrorText(failure, englishT)).toBe(text);
  });
});
