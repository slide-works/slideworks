import { afterEach, describe, expect, it, vi } from 'vitest';
import { fileContentPath, getFile } from './getFile';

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
