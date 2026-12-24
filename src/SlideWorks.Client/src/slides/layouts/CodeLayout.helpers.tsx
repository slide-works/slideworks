import { useEffect, useRef, useState } from 'react';
import { measureSlide } from '../../checks/measureSlide';
import { drawingsSettled } from '../../drawings/settled';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { sampleDeck } from '../../test-support/fixtures/screens';
import { SlideRenderer } from '../SlideRenderer';
import type { SlideDeck } from '../slots';
import type { CodeSlots } from '../slots/code';
import { harbour } from './CodeLayout.samples';

// Spec-only support for CodeLayout.spec: a code slide on a palette, at a step.

function deckOf(palette: string): SlideDeck {
  return {
    title: sampleDeck.title,
    author: sampleDeck.author,
    parts: sampleDeck.parts,
    look: lookViewOf('talk', palette),
    deepDives: [],
  };
}

type SlideProps = {
  slots: CodeSlots;
  step?: number;
  palette?: string;
  surface?: 'light' | 'dark';
  number?: number;
};

// A plain function, not a component: a component test file can't use a component of its own file in JSX.
function slideOf({ slots, step = 0, palette = 'cobalt', surface, number = 3 }: SlideProps) {
  return (
    <SlideRenderer
      slide={{ number, layout: 'code', part: 1, deepDive: false, surface, slots }}
      deck={deckOf(palette)}
      total={sampleDeck.slides.length}
      step={step}
    />
  );
}

export function CodeSlideFixture(props: Partial<SlideProps>) {
  return slideOf({ slots: harbour, ...props });
}

// Twenty slides, as a deck page's thumbnails mount them.
export function TwentyCodeSlidesFixture({
  count,
  slots = harbour,
}: {
  count: number;
  slots?: CodeSlots;
}) {
  return (
    <div data-testid="slides">
      {Array.from({ length: count }, (_, i) => (
        <div key={i}>{slideOf({ slots, number: i + 1 })}</div>
      ))}
    </div>
  );
}

// The slide's findings once every drawing has finished, as data-findings.
export function MeasuredCodeSlideFixture({
  slots,
  step = 0,
  palette = 'cobalt',
  surface,
}: {
  slots: CodeSlots;
  step?: number;
  palette?: string;
  surface?: 'light' | 'dark';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [findings, setFindings] = useState<string>();
  useEffect(() => {
    const root = ref.current!;
    void drawingsSettled(root).then(() => {
      const frame = root.querySelector<HTMLElement>('[data-testid="slide-frame"]')!;
      setFindings(JSON.stringify(measureSlide(frame, 3)));
    });
  }, []);
  return (
    <div ref={ref} data-testid="measured" data-findings={findings}>
      {slideOf({ slots, step, palette, surface })}
    </div>
  );
}
