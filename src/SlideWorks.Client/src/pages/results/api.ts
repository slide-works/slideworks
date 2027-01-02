import { api } from '../../api/client';
import type { AnswerPage, TalkList, TalkView } from './types';

// SW-12 K5: a talk's results, for people who can present the deck.
export const resultsPath = (deckId: string) => `/api/decks/${encodeURIComponent(deckId)}/results`;

export const csvPath = (deckId: string, talkId: string) =>
  `${resultsPath(deckId)}/${encodeURIComponent(talkId)}/csv`;

export const getTalkList = (deckId: string) => api.get<TalkList>(resultsPath(deckId));

export const getTalk = (deckId: string, talkId: string) =>
  api.get<TalkView>(`${resultsPath(deckId)}/${encodeURIComponent(talkId)}`);

// 100 answers of a round of texts, after the answer numbered `after`.
export const getAnswerPage = (deckId: string, roundId: string, after = 0) =>
  api.get<AnswerPage>(
    `${resultsPath(deckId)}/rounds/${encodeURIComponent(roundId)}/answers?after=${after}`,
  );
