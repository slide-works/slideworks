import { ApiError, api } from '../api/client';
import { languagePath } from '../guest/language/GuestLanguageContext';
import type { PollControlView } from '../polls/types';
import { receivedClock } from '../time/received';
import type {
  QuizActionRequest,
  QuizName,
  QuizNameTaken,
  QuizPlayerList,
  QuizTimeRequest,
} from './types';

// The presenter's quiz routes (SW-11 C7). `slide` is the 1-based slide number. Each action answers with the slide's
// PollControlView. A refusal is an ApiError with the code as its message: 409 not_live or wrong_phase; 404 for a slide
// that isn't a quiz (or a deck that can't be viewed), 403 when the caller can view but not present.
function quizPath(deckId: string, slide: number): string {
  return `/api/decks/${encodeURIComponent(deckId)}/quiz/${slide}`;
}

function act(deckId: string, slide: number, path: string, body?: object): Promise<PollControlView> {
  return api.post<PollControlView>(`${quizPath(deckId, slide)}/${path}`, body).then(receivedClock);
}

export const startQuizQuestion = (deckId: string, slide: number, at: QuizActionRequest) =>
  act(deckId, slide, 'start', at);
export const closeQuizQuestion = (deckId: string, slide: number, at: QuizActionRequest) =>
  act(deckId, slide, 'close', at);
export const addQuizTime = (deckId: string, slide: number, at: QuizActionRequest) =>
  act(deckId, slide, 'time', { ...at, seconds: 10 } satisfies QuizTimeRequest);
export const showQuizAnswer = (deckId: string, slide: number, at: QuizActionRequest) =>
  act(deckId, slide, 'answer', at);
export const replayQuizQuestion = (deckId: string, slide: number, at: QuizActionRequest) =>
  act(deckId, slide, 'replay', at);
export const playQuizAgain = (deckId: string, slide: number, run: string) =>
  act(deckId, slide, 'again', { run });

export const getQuizPlayers = (deckId: string, slide: number) =>
  api.get<QuizPlayerList>(`${quizPath(deckId, slide)}/players`);
export const renameQuizPlayer = (deckId: string, slide: number, player: string) =>
  act(deckId, slide, `players/${encodeURIComponent(player)}/rename`);

// The guest's name routes (C8), with the language's path prefix when the phone has one.
const joinQuizPath = (code: string, language?: string | null) =>
  `${languagePath(language)}/api/join/${encodeURIComponent(code)}/quiz`;

// A taken name is an outcome, not an error, because its body carries a free one.
export type QuizNameOutcome =
  { type: 'accepted'; name: string } | { type: 'taken'; suggestion: string };

// PUT /api/join/{code}/quiz/name. Any other refusal throws ApiError with a QUIZ_NAME_REFUSALS code as its message. A
// call that never reached the server rejects with fetch's own TypeError.
export async function putQuizName(
  code: string,
  name: string,
  language?: string | null,
): Promise<QuizNameOutcome> {
  const response = await fetch(`${joinQuizPath(code, language)}/name`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  if (response.ok) return { type: 'accepted', name: ((await response.json()) as QuizName).name };
  const refusal = await refusalOf(response);
  if (response.status === 409 && refusal?.error === 'name_taken') {
    return { type: 'taken', suggestion: (refusal as QuizNameTaken).suggestion };
  }
  throw new ApiError(refusal?.error ?? `Request failed (${response.status})`, response.status);
}

// A refusal's body, or null when it has none that reads (a proxy's error page).
async function refusalOf(response: Response): Promise<{ error?: string } | null> {
  try {
    return (await response.json()) as { error?: string };
  } catch {
    return null;
  }
}

// GET /api/join/{code}/quiz/suggestion: a free name, in English in every language (D20). Refusals are ApiErrors, as for
// putQuizName.
export function getQuizSuggestion(code: string, language?: string | null): Promise<string> {
  return api
    .get<QuizName>(`${joinQuizPath(code, language)}/suggestion`)
    .then((suggestion) => suggestion.name);
}
