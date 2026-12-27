import { memo, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { LookView } from '../../api/types';
import { useFitWidth } from '../../pages/deck/useFitWidth';
import { ImageSrcContext } from '../../slides/ImageSrcContext';
import { StaticJoinProvider, type JoinValue } from '../../slides/JoinContext';
import { PrintingProvider } from '../../slides/printing';
import { SlideRenderer, type RenderableSlide } from '../../slides/SlideRenderer';
import type { SlideDeck } from '../../slides/slots';
import { allowedLayouts } from './allowedLayouts';
import { SAMPLE_PICTURE } from './samplePicture';
import { sampleDeck, sampleSlides } from './samples';
import { SLIDE_TYPES_TEST_IDS as IDS } from './testIds';

const SLIDE_WIDTH = 1920;

// What the join slide draws: nobody is live, and the address is nobody's.
const SAMPLE_JOIN: JoinValue = {
  join: {
    code: '123456',
    codeLabel: '123 456',
    joinUrl: 'https://example.com/123456',
    hostLabel: 'example.com',
    live: false,
  },
  live: false,
  joinedCount: null,
};

const samplePicture = () => SAMPLE_PICTURE;

// A custom layout's sample slide, as its review gives it.
export type CustomSample = { name: string; steps: number; sample: { [slot: string]: unknown } };

// Every layout a template allows, as a slide of sample content in its look with the layout's name
// under it: the built-ins its look names and the live room's, then its custom layouts. A custom
// layout with no sample to draw is listed by name.
export function SlideTypes({
  look,
  samples = [],
}: {
  look: LookView;
  samples?: readonly CustomSample[];
}) {
  const heading = useId();
  // By value: an edit that changes nothing a slide shows redraws none of them. Deferred: a change
  // that does gives way to typing.
  const key = useDeferredValue(JSON.stringify(look));
  const deck = useMemo((): SlideDeck => {
    const drawn = JSON.parse(key) as LookView;
    return {
      title: sampleDeck.title,
      author: sampleDeck.author,
      parts: sampleDeck.parts,
      look: drawn,
      deepDives: [],
    };
  }, [key]);
  const layouts = allowedLayouts(deck.look.template.layouts);
  const custom = deck.look.customLayouts.map((layout) => layout.name);
  const wanted = JSON.stringify([layouts, custom, samples]);
  const tiles = useMemo(() => {
    const [builtIn, names, drawn] = JSON.parse(wanted) as [
      typeof layouts,
      string[],
      CustomSample[],
    ];
    const slides = sampleSlides(builtIn).map((slide) => ({
      name: String(slide.layout),
      slide: slide as RenderableSlide | null,
    }));
    for (const name of names) {
      const own = drawn.find((entry) => entry.name === name);
      slides.push({
        name,
        slide:
          own === undefined
            ? null
            : ({
                number: slides.length + 1,
                layout: name,
                part: 1,
                deepDive: false,
                steps: own.steps,
                slots: own.sample,
              } as unknown as RenderableSlide),
      });
    }
    return slides;
  }, [wanted]);

  return (
    <section data-testid={IDS.section} aria-labelledby={heading} className="@container grid gap-2">
      <h2 id={heading} className="text-sm font-semibold text-ink">
        Slide types
      </h2>
      <p className="sr-only">
        A sample slide for each layout this template allows, with the layout’s name under it.
      </p>
      <ul className="grid grid-cols-1 gap-x-3 gap-y-4 @sm:grid-cols-2 @4xl:grid-cols-4">
        {tiles.map(({ name, slide }) => (
          <li key={name} data-testid={IDS.item} data-layout-name={name} className="min-w-0">
            <SlideTile slide={slide} deck={deck} total={tiles.length} />
            <p className="mt-1 text-right font-mono text-meta wrap-anywhere text-ink-muted">
              {name}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

// True once the element has come near the viewport, and from then on.
function useNearViewport() {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (element === null || near) return;
    const observer = new IntersectionObserver(
      (entries) => entries.some((entry) => entry.isIntersecting) && setNear(true),
      { rootMargin: '400px' },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [near]);
  return { ref, near };
}

// One slide, scaled to its tile and drawn once the tile is near the screen. A picture of the
// slide: hidden from assistive tech and inert.
const SlideTile = memo(function SlideTile({
  slide,
  deck,
  total,
}: {
  slide: RenderableSlide | null;
  deck: SlideDeck;
  total: number;
}) {
  const { ref, near } = useNearViewport();
  return (
    <div
      ref={ref}
      className="relative aspect-video overflow-hidden rounded-md border border-edge bg-panel"
    >
      {slide === null ? (
        <p className="grid h-full place-items-center text-meta text-ink-muted">No sample to show</p>
      ) : near ? (
        <Picture slide={slide} deck={deck} total={total} />
      ) : null}
    </div>
  );
});

function Picture({
  slide,
  deck,
  total,
}: {
  slide: RenderableSlide;
  deck: SlideDeck;
  total: number;
}) {
  const { ref, scale } = useFitWidth<HTMLDivElement>(SLIDE_WIDTH);
  // A quiz has nobody to name at its last step, so it shows its start screen, as in other stills.
  const step = slide.layout === 'quiz' ? 0 : Number.MAX_SAFE_INTEGER;
  const drawn = <SlideRenderer slide={slide} deck={deck} total={total} step={step} />;
  return (
    <div ref={ref} aria-hidden inert className="pointer-events-none absolute inset-0">
      <div
        className="absolute top-0 left-0 origin-top-left"
        style={{ transform: `scale(${scale})`, visibility: scale > 0 ? 'visible' : 'hidden' }}
      >
        <ImageSrcContext value={samplePicture}>
          <StaticJoinProvider value={SAMPLE_JOIN}>
            {/* As printed, a video slide loads nothing from YouTube. */}
            {slide.layout === 'video' ? <PrintingProvider>{drawn}</PrintingProvider> : drawn}
          </StaticJoinProvider>
        </ImageSrcContext>
      </div>
    </div>
  );
}
