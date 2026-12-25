import { useEffect, useState } from 'react';
import { ApiError } from '../api/client';
import { getPreview } from './api';
import type { PreviewView } from './types';

const ASK_AGAIN_MS = 2000;

export type PreviewLoad =
  | { kind: 'gone' }
  // `view` is null until a first answer; `failed` says the last request did not get one.
  | { kind: 'open'; view: PreviewView | null; failed: boolean };

// Reads the preview, and again every 2 seconds while it is being drawn or the last request failed. The next request is
// only timed once the last one has answered, so there are never two at once.
export function usePreview(id: string): PreviewLoad {
  const [load, setLoad] = useState<PreviewLoad>({ kind: 'open', view: null, failed: false });

  useEffect(() => {
    let left = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const askLater = () => {
      timer = setTimeout(ask, ASK_AGAIN_MS);
    };
    const ask = () => {
      void getPreview(id).then(
        (view) => {
          if (left) return;
          setLoad({ kind: 'open', view, failed: false });
          if (view.state === 'drawing') askLater();
        },
        (error: unknown) => {
          if (left) return;
          if (error instanceof ApiError && error.status === 404) {
            setLoad({ kind: 'gone' });
            return;
          }
          setLoad((last) => ({
            kind: 'open',
            view: last.kind === 'open' ? last.view : null,
            failed: true,
          }));
          askLater();
        },
      );
    };
    ask();
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [id]);

  return load;
}
