import { act, createElement, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import type { PollControlView } from '../../polls/types';
import type { PollScreen } from '../../slides/PollContext';
import { PollScreenFixture } from '../../slides/PollScreenFixture';
import type { Slots } from '../../slides/slots';
import { SlideNumberContext } from '../../slides/slideNumber';
import { questionControlView } from '../../test-support/fixtures/questionStates';
import type { QuestionResults } from '../types';
import { useQuestionScreen } from './useQuestionScreen';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// What the hook gives a slide of this layout and these slots while the presenter's view is `control`.
async function screenOf<L extends QuestionResults['type']>(
  layout: L,
  slots: Slots[L],
  control: PollControlView,
) {
  let seen: PollScreen | null = null;
  const report = (screen: PollScreen | null) => {
    seen = screen;
  };
  function Reader() {
    const screen = useQuestionScreen(layout, slots);
    useEffect(() => report(screen));
    return null;
  }
  const root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      createElement(PollScreenFixture, {
        control,
        children: createElement(
          SlideNumberContext,
          { value: control.slide },
          createElement(Reader),
        ),
      }),
    ),
  );
  await act(() => root.unmount());
  return seen as PollScreen | null;
}

const guess = questionControlView('guessShown');
const range = { question: guess.question, lowest: 0, highest: 500 };
const grid = questionControlView('grid');
const ideas = {
  question: grid.question,
  items: grid.options,
  x: ['Easy', 'Hard'] as [string, string],
  y: ['Small gain', 'Big gain'] as [string, string],
};
const pin = questionControlView('pin');
const picture = (image: string) => ({ question: pin.question, image: { image, alt: 'A plan' } });

describe('useQuestionScreen', () => {
  it('keeps the results and the real number of a guess that has the slide’s range', async () => {
    expect(await screenOf('guess', range, guess)).toMatchObject({
      answer: 137,
      results: guess.results,
    });
  });

  it.each([
    ['lowest', { ...range, lowest: 1 }],
    ['highest', { ...range, highest: 400 }],
  ])('drops both once the slide’s %s has changed', async (_end, slots) => {
    const screen = await screenOf('guess', slots, guess);
    expect(screen).toMatchObject({ phase: 'closed', answered: 38 });
    expect(screen?.answer).toBeUndefined();
    expect(screen?.results).toBeUndefined();
  });

  it('drops a real number that has no results to check it against', async () => {
    const screen = await screenOf('guess', range, { ...guess, results: undefined });
    expect(screen).toMatchObject({ phase: 'closed' });
    expect(screen?.answer).toBeUndefined();
  });

  it('keeps a grid’s results only while it has as many ideas', async () => {
    expect((await screenOf('grid', ideas, grid))?.results).toEqual(grid.results);
    const fewer = await screenOf('grid', { ...ideas, items: grid.options.slice(1) }, grid);
    expect(fewer?.results).toBeUndefined();
  });

  it('keeps a pin’s results only on the same picture', async () => {
    expect((await screenOf('pin', picture('office-floor-plan'), pin))?.results).toEqual(
      pin.results,
    );
    expect((await screenOf('pin', picture('another'), pin))?.results).toBeUndefined();
  });
});
