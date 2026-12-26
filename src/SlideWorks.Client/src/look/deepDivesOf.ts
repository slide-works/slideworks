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

// A slide as the divider lists it: its kicker when it has one, else its headline slot, or the title
// of a title or divider slide, a quote slide's quote, a statement slide's statement, the question of a slide
// the room answers (poll, word-cloud, open-text, scales, ranking, points, grid, guess, pin), or a qa slide's title.
function headlineOf(slide: DeepDiveSource): string {
  // A short kicker names the topic better than the whole headline.
  const { kicker } = slide.slots as { kicker?: string };
  if (kicker) return kicker;
  switch (slide.layout) {
    case 'title':
    case 'divider':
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

// The deck's slides flagged deep_dive, in order (SW-2 L10), for the dividers to list.
export function deepDivesOf(slides: readonly DeepDiveSource[]): DeepDive[] {
  return slides
    .filter((slide) => slide.deepDive)
    .map((slide) => ({ part: slide.part, number: slide.number, headline: headlineOf(slide) }));
}
