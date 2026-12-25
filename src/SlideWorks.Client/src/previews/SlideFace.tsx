import type { PreviewSlide, PreviewState } from './types';

const BOX =
  'grid aspect-video w-full min-w-0 content-center gap-1 rounded-md border p-3 text-center text-meta wrap-anywhere';

// A slide's picture, or what stands in its place until there is one. The slide's state alone decides, except that
// nothing is still on its way once the drawing has stopped.
export function SlideFace({ slide, preview }: { slide: PreviewSlide; preview: PreviewState }) {
  if (slide.state === 'drawn' && slide.picture !== null) {
    return (
      <img
        src={slide.picture}
        alt=""
        className="block aspect-video w-full rounded-md border border-edge bg-panel object-contain"
      />
    );
  }
  if (slide.state === 'refused' || slide.state === 'failed') {
    return (
      <span className={`${BOX} border-bad/40 bg-bad-soft text-bad`}>
        <strong>Not drawn</strong>
        <span>{slide.error}</span>
      </span>
    );
  }
  const waiting = slide.state === 'drawing' ? 'Drawing' : 'Waiting to be drawn';
  return (
    <span className={`${BOX} border-dashed border-edge-strong text-ink-muted`}>
      {preview === 'stopped' ? 'Not drawn' : waiting}
    </span>
  );
}
