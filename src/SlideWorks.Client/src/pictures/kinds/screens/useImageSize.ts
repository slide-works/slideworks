import { useEffect, useState } from 'react';
import type { Size } from './fitImage';

export type Loaded = { state: 'pending' } | { state: 'done'; size: Size } | { state: 'failed' };

const sizeOf = (src: string) =>
  new Promise<Loaded>((resolve) => {
    const image = new Image();
    image.onload = () =>
      resolve({ state: 'done', size: { width: image.naturalWidth, height: image.naturalHeight } });
    image.onerror = () => resolve({ state: 'failed' });
    image.src = src;
  });

// The pixel size of images the page has already decoded, read once. `pending` until then; `failed` only if the browser
// can no longer decode one (the page checked them before drawing). Object URLs hold no line break, so they are the key.
export function useImageSizes(sources: readonly string[]): Loaded[] {
  const key = sources.join('\n');
  const [loaded, setLoaded] = useState<{ key: string; sizes: Loaded[] }>();
  useEffect(() => {
    let current = true;
    Promise.all(key.split('\n').map(sizeOf)).then((sizes) => current && setLoaded({ key, sizes }));
    return () => {
      current = false;
    };
  }, [key]);
  return loaded?.key === key ? loaded.sizes : sources.map(() => ({ state: 'pending' }));
}
