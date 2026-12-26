import { describe, expect, it } from 'vitest';
import { questionControlView } from '../../test-support/fixtures/questionStates';
import type { PollControlView } from '../../polls/types';
import type { PinRegion } from '../slides/texts';
import { leadOf } from './leads';
import { questionSettings } from './questionWords';

const line = (view: PollControlView) =>
  leadOf(view)
    ?.map((part) => (typeof part === 'string' ? part : part.text))
    .join('') ?? null;

const grid = (...rows: ([number, number] | null)[]) =>
  questionControlView('grid', {
    results: { type: 'grid', rows: rows.map((r) => r && { x: r[0], y: r[1] }), dots: [] },
  });

describe('leadOf on a grid, a guess and a pin', () => {
  it('leads_WhenGridIdeasTieOrAreUnplaced_ShouldNameTheFirstPlaced', () => {
    expect(line(grid(null, [0, 0], [0, 0], null))).toBe(
      'Big gain: Deploy in one step. Hard: Deploy in one step.',
    );
  });

  it('leads_WhenEachRegion_ShouldSayItInWords', () => {
    const words: Record<PinRegion, string> = {
      topLeft: 'top left',
      top: 'top',
      topRight: 'top right',
      left: 'left',
      middle: 'middle',
      right: 'right',
      bottomLeft: 'bottom left',
      bottom: 'bottom',
      bottomRight: 'bottom right',
    };
    for (const [region, said] of Object.entries(words) as [PinRegion, string][]) {
      const view = questionControlView('pin', {
        results: { type: 'pin', dots: [], busiest: { region, count: 2 } },
      });
      expect(line(view)).toBe(`Busiest spot: ${said}, 2 of 38 pins.`);
    }
  });

  it('leads_WhenTheMiddleGuessAndTheRealNumberAreZero_ShouldSayBoth', () => {
    const view = questionControlView('guess', {
      results: { type: 'guess', bins: [], middle: 0 },
    });
    view.settings.answer = 0;
    expect(line(view)).toBe('Middle guess 0. The real number is 0.');
  });
});

describe('large counts', () => {
  it('leads_WhenPinsPassAThousand_ShouldGroupTheDigits', () => {
    const view = questionControlView('pin', {
      answered: 2500,
      results: { type: 'pin', dots: [], busiest: { region: 'top', count: 1200 } },
    });
    expect(line(view)).toBe('Busiest spot: top, 1,200 of 2,500 pins.');
  });
});

describe('questionSettings on a grid, a guess and a pin', () => {
  it('questionSettings_WhenReleaseTwo_ShouldSayItsOwnSetting', () => {
    const grid = { type: 'grid', x: ['a', 'b'], y: ['c', 'd'] } as const;
    expect(questionSettings({ ...grid, x: ['a', 'b'], y: ['c', 'd'] }, 1)).toBe('1 idea');
    expect(questionSettings({ type: 'guess', lowest: 0, highest: 500 }, 0)).toBe('0 to 500');
    expect(questionSettings({ type: 'pin', image: { image: 'i', alt: 'a' } }, 0)).toBe('1 pin');
  });
});
