import type { LookView } from '../api/types';
import type { AudienceState } from './audienceEvents';

// GET /api/join/{code} (SW-5 J3), the shape of src/contracts/screens/guest.json. No slides are sent up front (D15): the
// slide on screen arrives inside state. It never carries notes, viewers, the owner's email, the timer or deep-dive marks.
export type GuestView = {
  deckTitle: string;
  presenterName: string;
  look: LookView;
  // The player's URL when the deck is shared by link, otherwise null.
  deckUrl: string | null;
  joinUrl?: string;
  joinHostLabel?: string;
  state: AudienceState;
  // The 16 catalogue languages a live deck offers the guest (D21), null in the lobby and after the talk.
  translations: GuestTranslations | null;
  // There when the deck has a file for the audience (SW-569 C11), whatever the phase.
  hasFiles?: true;
};

// One language a guest can pick (SW-883 K5): its name in its own script, its English name, the short label for the
// chip, and how much of the deck is translated into it, as a whole percentage (the primary is 100).
export type GuestLanguage = {
  code: string;
  name: string;
  englishName: string;
  short: string;
  complete: number;
  // How much of the deck exists in it: every slide, some, or none (the guest then reads the primary, D21).
  slides: 'all' | 'some' | 'none';
};

// The deck's languages: the primary first, then the deck's list in order.
export type GuestTranslations = {
  primary: string;
  languages: GuestLanguage[];
};

// What the phone does with the call: the 404 body {"error":"no_session"} is the same whatever the reason.
export const NO_SESSION = 'no_session';
export const TOO_MANY_ATTEMPTS = 'too_many_attempts';
