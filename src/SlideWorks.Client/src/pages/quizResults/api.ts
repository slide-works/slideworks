import { api } from '../../api/client';
import type { QuizResults, QuizResultsList } from '../../quiz/types';

// SW-11 C14: who picked what, for people who can present the deck (403 for anyone else who can view it).
export const quizResultsPath = (deckId: string) =>
  `/api/decks/${encodeURIComponent(deckId)}/quiz-results`;

export const getQuizResultsList = (deckId: string) =>
  api.get<QuizResultsList>(quizResultsPath(deckId));

export const getQuizResults = (deckId: string, run: string) =>
  api.get<QuizResults>(`${quizResultsPath(deckId)}/${encodeURIComponent(run)}`);

export const quizResultsCsvHref = (deckId: string, run: string) =>
  `${quizResultsPath(deckId)}/${encodeURIComponent(run)}/export`;
