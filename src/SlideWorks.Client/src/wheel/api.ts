// The wheel of the player on its own (C6).
import { api } from '../api/client';
import type { Wheel, WheelPick } from './types';

// What the last answer held, sent back with the next spin: the server stores nothing.
export type OwnSpinRequest = {
  off: number[];
  picked: number[];
  last: WheelPick | null;
  before: string[];
};

// Answers the wheel just spun, or the same wheel unspun when it can't spin.
export const spinWheel = (deckId: string, key: string, body: OwnSpinRequest) =>
  api.post<Wheel>(
    `/api/decks/${encodeURIComponent(deckId)}/wheels/${encodeURIComponent(key)}/spin`,
    body,
  );
