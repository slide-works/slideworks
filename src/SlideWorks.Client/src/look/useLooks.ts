import { useEffect, useState } from 'react';
import { ApiError, api } from '../api/client';
import type { LooksView } from '../api/types';

export type LooksLoad =
  { kind: 'loading' } | { kind: 'loaded'; looks: LooksView } | { kind: 'failed'; message: string };

// GET /api/looks: the templates the signed-in person may pick (the built-ins,
// their own and the ones shared with them) and the palettes. It is per person and
// the same for every deck, so it is read on its own (D20, SW-50 T4).
// `reloadOnFocus` reads it again when the window gets focus back, for a form that stays open while the person works on
// their templates in another tab. A list already loaded stays when such a reload fails.
export function useLooks({ reloadOnFocus = false } = {}): LooksLoad {
  const [load, setLoad] = useState<LooksLoad>({ kind: 'loading' });
  useEffect(() => {
    let active = true;
    let latest = 0;
    const read = () => {
      const mine = ++latest;
      api.get<LooksView>('/api/looks').then(
        (looks) => active && mine === latest && setLoad({ kind: 'loaded', looks }),
        (error: unknown) =>
          active &&
          mine === latest &&
          setLoad((current) =>
            current.kind === 'loaded'
              ? current
              : {
                  kind: 'failed',
                  message: error instanceof ApiError ? error.message : "Can't reach SlideWorks.",
                },
          ),
      );
    };
    read();
    if (reloadOnFocus) window.addEventListener('focus', read);
    return () => {
      active = false;
      window.removeEventListener('focus', read);
    };
  }, [reloadOnFocus]);
  return load;
}
