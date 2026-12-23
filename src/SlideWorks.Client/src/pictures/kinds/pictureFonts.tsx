import { useEffect, useState } from 'react';
import { withinFontLimit } from '../../look/fontsSettled';
import type { DrawTokens } from '../../drawings/tokens';

// The faces a picture's own texts need, loaded before anything is measured. A face is split into files by script and a file
// downloads only when text needs it, so a name in Cyrillic, Thai or Japanese is measured in the fallback unless its file
// has arrived. Use it at the top of a Draw that measures text:
//
//   const fonts = usePictureFonts(tokens, [...every text the picture draws], [400, 600, 700]);
//   if (fonts.state !== 'ready') return <PictureWait state={fonts} width={width} height={height} />;
//
// `state` is 'pending' until the files have arrived or the page's font limit (fontsSettled.ts) has passed, 'ready' after
// that (a face that failed is drawn in its fallback), or 'failed' with the reason when the browser has no font loading at all.
export type PictureFonts = { state: 'pending' | 'ready' | 'failed'; error?: string };

export function usePictureFonts(
  tokens: DrawTokens | undefined,
  texts: readonly string[],
  weights: readonly number[],
): PictureFonts {
  const family = tokens?.fontBody;
  const head = tokens?.fontHead;
  const key = JSON.stringify([family, head, texts, weights]);
  const [done, setDone] = useState<{ key: string; error?: string }>();
  useEffect(() => {
    if (family === undefined || head === undefined) return;
    let current = true;
    const all = JSON.parse(key) as [string, string, string[], number[]];
    const text = all[2].join(' ');
    (async () => {
      if (typeof document === 'undefined' || !('fonts' in document))
        throw new Error('the browser cannot load fonts');
      await withinFontLimit(
        Promise.allSettled(
          [family, head].flatMap((face) =>
            all[3].map((weight) => document.fonts.load(`${weight} 28px ${face}`, text)),
          ),
        ),
      );
      if (current) setDone({ key });
    })().catch((error: unknown) => {
      if (current) setDone({ key, error: error instanceof Error ? error.message : String(error) });
    });
    return () => {
      current = false;
    };
  }, [key, family, head]);
  if (done?.key !== key) return { state: 'pending' };
  return done.error === undefined ? { state: 'ready' } : { state: 'failed', error: done.error };
}

// What a picture shows while its fonts are not there: an empty box of its size that says pending, or failed with why.
export function PictureWait({
  state,
  width,
  height,
}: {
  state: PictureFonts;
  width: number;
  height: number;
}) {
  return (
    <div
      data-testid="picture-wait"
      data-drawing={state.state}
      data-drawing-error={state.error}
      style={{ width, height }}
    />
  );
}
