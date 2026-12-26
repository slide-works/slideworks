import { useLayoutEffect, useState } from 'react';

// How long to wait after each failed load before asking again, and then every time after those. Each wait is from half
// to one and a half times as long, so that a room of phones that failed together doesn't ask together.
const WAITS = [2000, 5000, 10000];
const EVERY = 30000;

// The picture that has loaded or failed, by its name. Its shape is null when it can't be shown; errors counts the loads
// that failed, and stays 0 for a picture that came with no size of its own, which asking again wouldn't change.
type Loaded = { image: string; shape: number | null; errors: number };

// Where one picture stands, and what its <img> tells: it is loading, has a shape, or has failed. A failed one is asked
// for again after growing waits while the page is visible, and at once when the browser is back online. It stays
// failed until it lands. Each new try is a new <img>, under `key`.
export function usePicture(image: string) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [tries, setTries] = useState(0);
  // A shape counts only for the picture it was measured on, so one swapped for another waits again.
  const own = loaded?.image === image ? loaded : null;
  const failed = own !== null && own.shape === null;
  const errors = own?.errors ?? 0;

  useLayoutEffect(() => {
    if (!failed || errors === 0) return;
    const again = () => {
      stop();
      setTries((n) => n + 1);
    };
    // A wait that ends on a hidden page is made good when the page shows again.
    const due = () => {
      if (document.visibilityState === 'visible') again();
      else document.addEventListener('visibilitychange', due, { once: true });
    };
    const timer = setTimeout(due, (WAITS[errors - 1] ?? EVERY) * (0.5 + Math.random()));
    const stop = () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', due);
      window.removeEventListener('online', again);
    };
    window.addEventListener('online', again);
    return stop;
  }, [failed, errors, image]);

  return {
    key: `${image} ${tries}`,
    loading: own === null,
    failed,
    shape: own?.shape ?? null,
    onLoad(img: HTMLImageElement) {
      const { naturalWidth: width, naturalHeight: height } = img;
      const shape = width > 0 && height > 0 ? width / height : null;
      setLoaded({ image, shape, errors: 0 });
    },
    onError() {
      setLoaded((last) => ({
        image,
        shape: null,
        errors: (last?.image === image ? last.errors : 0) + 1,
      }));
    },
  };
}
