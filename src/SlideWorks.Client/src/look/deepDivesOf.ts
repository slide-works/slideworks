import { DEFAULT_JOIN_KICKER } from '../slides/layouts/joinKicker';
import { DEFAULT_QA_TITLE } from '../slides/layouts/qaTitle';
import type { DeepDive, LayoutName, Slots } from '../slides/slots';

type DeepDiveSource = {
  [L in LayoutName]: {
    number: number;
    part: number | null;
    deepDive: boolean;
    layout: L;
    slots: Slots[L];
  };
}[LayoutName];

// A slide's full name: its headline slot, or the title
// of a title, divider or quiz slide, a quote slide's quote, a statement slide's statement, the question of a slide
// the room answers (poll, word-cloud, open-text, scales, ranking, points, grid, guess, pin), or a qa slide's title.
function headlineOf(slide: DeepDiveSource): string {
  switch (slide.layout) {
    case 'title':
    case 'divider':
    case 'quiz':
      return slide.slots.title;
    case 'quote':
      return slide.slots.quote;
    case 'statement':
      return slide.slots.statement;
    case 'join':
      return DEFAULT_JOIN_KICKER;
    case 'poll':
    case 'word-cloud':
    case 'open-text':
    case 'scales':
    case 'ranking':
    case 'points':
    case 'grid':
    case 'guess':
    case 'pin':
      return slide.slots.question;
    case 'qa':
      return slide.slots.title ?? DEFAULT_QA_TITLE;
    default:
      return slide.slots.headline;
  }
}

const kickerOf = (slide: DeepDiveSource) => (slide.slots as { kicker?: string }).kicker;

// The deck's slides flagged deep_dive, in order (SW-2 L10), for the dividers to list. A short
// kicker names the topic better than the whole headline, unless another deep dive of the part
// has the same one.
export function deepDivesOf(slides: readonly DeepDiveSource[]): DeepDive[] {
  const dives = slides.filter((slide) => slide.deepDive);
  const repeated = (slide: DeepDiveSource) =>
    dives.some(
      (other) =>
        other !== slide && other.part === slide.part && kickerOf(other) === kickerOf(slide),
    );
  return dives.map((slide) => {
    const kicker = kickerOf(slide);
    const headline = kicker && !repeated(slide) ? kicker : headlineOf(slide);
    return { part: slide.part, number: slide.number, headline };
  });
}
