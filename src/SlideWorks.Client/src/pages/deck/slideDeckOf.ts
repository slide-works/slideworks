import type { DeckPageView } from '../../api/types';
import { deepDivesOf } from '../../look/deepDivesOf';
import type { SlideDeck } from '../../slides/slots';

// The deck as the deck page draws it: the same as the player's, so footers match, with nothing in it running.
export function slideDeckOf(view: DeckPageView): SlideDeck {
  return {
    title: view.title,
    author: view.author,
    parts: view.parts,
    look: view.look,
    deepDives: deepDivesOf(view.slides),
    interactive: false,
  };
}
