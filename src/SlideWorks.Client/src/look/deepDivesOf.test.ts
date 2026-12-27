import { describe, expect, it } from 'vitest';
import { sampleDeck } from '../test-support/fixtures/screens';
import { deepDivesOf } from './deepDivesOf';

describe('deepDivesOf', () => {
  it('lists only the slides flagged deep dive, in order, with part, number and headline', () => {
    const slides = sampleDeck.slides.map((slide) => ({
      ...slide,
      deepDive: [1, 2, 6, 13, 16].includes(slide.number),
    }));
    const byNumber = (n: number) => slides.find((slide) => slide.number === n)!;
    expect(deepDivesOf(slides)).toEqual(
      [1, 2, 6, 13, 16].map((n) => ({
        part: byNumber(n).part,
        number: n,
        headline: expectedHeadline(byNumber(n)),
      })),
    );
  });

  it("takes the sample deck's own flags", () => {
    const flagged = sampleDeck.slides.filter((slide) => slide.deepDive);
    expect(flagged.length).toBeGreaterThan(0);
    expect(deepDivesOf(sampleDeck.slides).map((dive) => dive.number)).toEqual(
      flagged.map((slide) => slide.number),
    );
  });

  it('lists a slide by its kicker when it has one, else by its headline', () => {
    const slides = [
      {
        number: 4,
        part: 2,
        deepDive: true,
        layout: 'statement' as const,
        slots: { kicker: 'The point', statement: 'Small batches are how we find out sooner.' },
      },
      {
        number: 5,
        part: null,
        deepDive: true,
        layout: 'flow' as const,
        slots: {
          headline: 'From idea to production',
          nodes: [{ title: 'Idea' }, { title: 'Production' }],
        },
      },
    ];
    expect(deepDivesOf(slides)).toEqual([
      { part: 2, number: 4, headline: 'The point' },
      { part: null, number: 5, headline: 'From idea to production' },
    ]);
  });

  it('lists by headline the deep dives of a part that share a kicker', () => {
    const slide = { deepDive: true, layout: 'statement' as const };
    const dive = (number: number, part: number, statement: string) => ({
      ...slide,
      number,
      part,
      slots: { kicker: 'Exercise', statement },
    });
    const slides = [dive(1, 1, 'Map it.'), dive(2, 1, 'Cut it.'), dive(3, 2, 'Ship it.')];
    expect(deepDivesOf(slides).map((d) => d.headline)).toEqual(['Map it.', 'Cut it.', 'Exercise']);
  });

  it('lists a scales, ranking or points slide by its question', () => {
    const slide = { part: null, deepDive: true };
    const slides = [
      {
        ...slide,
        number: 1,
        layout: 'scales' as const,
        slots: { question: 'How ready?', statements: [] },
      },
      {
        ...slide,
        number: 2,
        layout: 'ranking' as const,
        slots: { question: 'What first?', items: [] },
      },
      {
        ...slide,
        number: 3,
        layout: 'points' as const,
        slots: { question: 'Where next?', options: [] },
      },
    ];
    expect(deepDivesOf(slides).map((dive) => dive.headline)).toEqual([
      'How ready?',
      'What first?',
      'Where next?',
    ]);
  });

  it('lists a grid, guess or pin slide by its question', () => {
    const slide = { part: null, deepDive: true };
    const slides = [
      {
        ...slide,
        number: 1,
        layout: 'grid' as const,
        slots: {
          question: 'Where does it go?',
          items: [],
          x: ['Low', 'High'] as [string, string],
          y: ['Low', 'High'] as [string, string],
        },
      },
      {
        ...slide,
        number: 2,
        layout: 'guess' as const,
        slots: { question: 'How many?', lowest: 0, highest: 10 },
      },
      {
        ...slide,
        number: 3,
        layout: 'pin' as const,
        slots: { question: 'Where is it?', image: { image: 'img_sample0001', alt: 'A map' } },
      },
    ];
    expect(deepDivesOf(slides).map((dive) => dive.headline)).toEqual([
      'Where does it go?',
      'How many?',
      'Where is it?',
    ]);
  });

  it('lists a quiz slide by its title', () => {
    const slides = [
      {
        number: 4,
        part: 1,
        deepDive: true,
        layout: 'quiz' as const,
        slots: { title: 'On-call basics', questions: [{ question: 'Who do you page first?' }] },
      },
    ];
    expect(deepDivesOf(slides)).toEqual([{ part: 1, number: 4, headline: 'On-call basics' }]);
  });

  it('is empty when no slide is flagged', () => {
    expect(deepDivesOf(sampleDeck.slides.map((slide) => ({ ...slide, deepDive: false })))).toEqual(
      [],
    );
  });
});

// The headline each layout carries: a title or divider slide's title, a quote
// slide's quote, every other layout's headline slot.
function expectedHeadline(slide: (typeof sampleDeck.slides)[number]): string {
  const slots = slide.slots as {
    kicker?: string;
    title?: string;
    quote?: string;
    headline?: string;
  };
  if (slots.kicker) return slots.kicker;
  if (slide.layout === 'title' || slide.layout === 'divider') return slots.title!;
  if (slide.layout === 'quote') return slots.quote!;
  return slots.headline!;
}
