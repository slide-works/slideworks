import type { ReadingInCount } from '../guest/audienceEvents';

// GET, POST /api/decks/{id}/live (SW-5 J2): the deck's live session as the owner sees it. Mirrors
// src/contracts/screens/live.json. sessionId is null while no session is open. readingIn is the guests connected now by
// the language they read (SW-886 K11), null while translations are off or the deck is not live. screenCaptions is the
// language the big screen shows the speaker's words in (null: as heard) and the ones it can be set to (the deck's primary
// and translation languages, none while translations are off).
export type LiveView = {
  sessionId: string | null;
  code: string;
  codeLabel: string;
  joinUrl: string;
  hostLabel: string;
  live: boolean;
  joinedCount: number;
  joinBar: boolean;
  captions: boolean;
  screenCaptions: ScreenCaptions;
  readingIn: ReadingInCount[] | null;
};

export type ScreenCaptions = { language: string | null; languages: string[] };
