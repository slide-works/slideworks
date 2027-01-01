// Mirrors src/SlideWorks.WebApi/Realtime/DeckEvent.cs: every event names its deck and has a "type" discriminator.
// Add an event here when one is added there.

/** The deck's content changed: re-read the deck. */
export interface DeckChanged {
  type: 'deckChanged';
  deckId: string;
}

/** A live session opened or ended: re-read, so the join slide and the join bar show the deck's live state (SW-5 D16). */
export interface LiveChanged {
  type: 'liveChanged';
  deckId: string;
}

/** The deck's feedback changed (SW-2070): a comment, reply, approval, rejection, resolve or reopen. Re-read
 * GET /api/decks/{id}/feedback. */
export interface FeedbackChanged {
  type: 'feedbackChanged';
  deckId: string;
}

/** The deck's files changed (SW-569 C5): added, replaced, renamed, linked, removed or put back. Re-read what shows them. */
export interface FilesChanged {
  type: 'filesChanged';
  deckId: string;
}

export type DeckEvent = DeckChanged | LiveChanged | FeedbackChanged | FilesChanged;
