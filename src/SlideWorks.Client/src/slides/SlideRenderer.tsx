import { useContext, type ComponentType } from 'react';
import { SlideTimerProvider } from '../countdown/CountdownSource';
import type { SlideTimer } from '../countdown/types';
import { quizStepAt } from '../quiz/slides/stage';
import { StillQuizContext } from '../quiz/slides/StillQuizContext';
import { lookStyle } from '../look/lookStyle';
import type { SlideWheel } from '../wheel/types';
import { SlideWheelProvider } from '../wheel/WheelSource';
import { CustomLayout, UnknownLayout } from './custom/CustomLayout';
import { LAYOUTS } from './layouts';
import { SlideFrame } from './SlideFrame';
import { SlideNumberContext } from './slideNumber';
import { SlidePartContext } from './slidePart';
import {
  LAYOUT_SURFACE,
  type LayoutName,
  type LayoutProps,
  type SlideDeck,
  type Slots,
  type Surface,
} from './slots';

// What a slide needs to render; both the play view's and the deck page's slides fit.
export type RenderableSlide = {
  [L in LayoutName]: {
    number: number;
    layout: L;
    part: number | null;
    deepDive: boolean;
    // The slide's step count, from the server; a custom layout's callout reveals after all but its own. Left out, 0.
    steps?: number;
    // The slide's own surface on a layout that can be either; left out or null, the layout's.
    surface?: Surface | null;
    // Left off when the slide has no timer.
    timer?: SlideTimer;
    // Left off when the slide isn't a wheel, and on a guest's slide.
    wheel?: SlideWheel;
    slots: Slots[L];
  };
}[LayoutName];

type SlideRendererProps = {
  slide: RenderableSlide;
  deck: SlideDeck;
  total: number;
  step: number;
  // A still picture of the slide: a quiz draws its start screen, whatever the step. Other layouts draw as ever.
  still?: boolean;
};

// One slide at its fixed 1920×1080 size, through the layout registry inside
// the theme frame. The player and the deck page's thumbnails scale it to fit.
// The deck's look goes on the slide's root as --sw-* custom properties, so
// changing the look re-skins every slide, dark ones included (SW-2 L10).
export function SlideRenderer({ slide, deck, total, step, still = false }: SlideRendererProps) {
  // A layout that is not a built-in is a custom one, if the deck's look has it. Own keys only: a
  // name such as constructor is not a built-in.
  const builtIn = Object.hasOwn(LAYOUTS, slide.layout);
  const custom = builtIn
    ? undefined
    : deck.look.customLayouts.find((layout) => layout.name === String(slide.layout));
  // The registry is keyed by layout, so this pairs the slide's layout with its
  // own slots; TypeScript can't correlate the two through the union by itself.
  const Layout = builtIn
    ? (LAYOUTS[slide.layout] as ComponentType<LayoutProps<LayoutName>>)
    : undefined;
  const own = custom?.surface ?? (builtIn ? LAYOUT_SURFACE[slide.layout] : 'light');
  // A quiz picks its surface by the step: dark on its start and winners screens, light on the others, whatever
  // surface the slide came with. Slots that aren't a quiz's keep the slide's.
  const shown = still && slide.layout === 'quiz' ? 0 : step;
  const stage = slide.layout === 'quiz' ? quizStepAt(slide.slots, shown)?.stage : undefined;
  // What the page draws in place of a still quiz's start screen; the layout reads it, and gets null anywhere else.
  const provided = useContext(StillQuizContext);
  const inPlace = still && stage === 'start' ? provided : null;
  const surface =
    stage === undefined
      ? (slide.surface ?? (own === 'either' ? 'light' : own))
      : inPlace === null && (stage === 'start' || stage === 'winners')
        ? 'dark'
        : 'light';
  return (
    <div
      data-testid={`slide-${slide.number}`}
      data-layout={slide.layout}
      className="relative overflow-hidden"
      style={{
        ...lookStyle(deck.look),
        width: 'var(--sw-slide-width)',
        height: 'var(--sw-slide-height)',
      }}
    >
      <SlideFrame
        layout={slide.layout}
        surface={surface}
        part={slide.part}
        parts={deck.parts}
        number={slide.number}
        total={total}
        deckTitle={deck.title}
        author={deck.author}
        look={deck.look}
        deepDive={slide.deepDive}
        titleStamp={slide.layout === 'title' ? (slide.slots.stamp ?? null) : null}
      >
        <SlideTimerProvider timer={slide.timer} still={still}>
          <SlideWheelProvider wheel={slide.wheel} still={still}>
            <SlidePartContext value={slide.part}>
              <SlideNumberContext value={slide.number}>
                <StillQuizContext value={inPlace}>
                  {Layout !== undefined ? (
                    <Layout slots={slide.slots} step={shown} deck={deck} />
                  ) : custom !== undefined ? (
                    <CustomLayout
                      layout={custom}
                      slots={slide.slots as unknown as { [name: string]: unknown }}
                      step={step}
                      steps={slide.steps ?? 0}
                    />
                  ) : (
                    <UnknownLayout />
                  )}
                </StillQuizContext>
              </SlideNumberContext>
            </SlidePartContext>
          </SlideWheelProvider>
        </SlideTimerProvider>
      </SlideFrame>
    </div>
  );
}
