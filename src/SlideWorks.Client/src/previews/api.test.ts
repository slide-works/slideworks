import { afterEach, describe, expect, it, vi } from 'vitest';
import preview from '../../../contracts/screens/page-preview.json';
import { stubFetch } from '../test-support/stubFetch';
import { getPreview, getPreviewSetting } from './api';

afterEach(() => vi.unstubAllGlobals());

const pathOf = (fetchMock: ReturnType<typeof stubFetch>) => String(fetchMock.mock.calls[0]?.[0]);

describe('previews api', () => {
  it('getPreview reads the sample from the preview route', async () => {
    const fetchMock = stubFetch(200, preview);
    const view = await getPreview('pv_T4nq8LxW2c');
    expect(pathOf(fetchMock)).toBe('/api/previews/pv_T4nq8LxW2c');
    expect(view.slides.map((slide) => slide.state)).toEqual([
      'drawn',
      'drawing',
      'waiting',
      'refused',
      'failed',
    ]);
    expect(view.slides[0]?.picture).toContain('/slides/1/picture');
  });

  it('getPreview refuses a preview that is not there', async () => {
    stubFetch(404, { error: 'Preview not found' });
    await expect(getPreview('pv_missing')).rejects.toMatchObject({ status: 404 });
  });

  it('getPreviewSetting reads the setting', async () => {
    const fetchMock = stubFetch(200, { serverPreviews: true });
    await expect(getPreviewSetting()).resolves.toEqual({ serverPreviews: true });
    expect(pathOf(fetchMock)).toBe('/api/preview-setting');
  });
});
