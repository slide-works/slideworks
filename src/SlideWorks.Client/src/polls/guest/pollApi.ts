import { ApiError, api } from '../../api/client';
import { languagePath } from '../../guest/language/GuestLanguageContext';
import { receivedActivity } from '../../time/received';
import type { AnswerRequest, GuestPollView, MyAnswer, PollTally, StaleAnswer } from '../types';

const pollPath = (code: string, language?: string | null) =>
  `${languagePath(language)}/api/join/${encodeURIComponent(code)}/poll`;

// GET /api/join/{code}/poll (V5), in the language when it has one (the path prefix, SW-883 K5): the activity, this guest's answer and the tally it may see. Throws ApiError: 400
// no_guest, 404 no_session.
export function getGuestPoll(code: string, language?: string | null): Promise<GuestPollView> {
  return api.get<GuestPollView>(pollPath(code, language)).then(receivedActivity);
}

// What a PUT came back with when the server answered with an answer: 200 accepted it, 409 refused it as stale and says
// what the phone should show now. Nothing was written on a 409. `late` says it came after the round's time ran out.
export type AnswerOutcome =
  { type: 'accepted'; answer: MyAnswer } | { type: 'stale'; current: GuestPollView; late?: true };

// PUT /api/join/{code}/poll/answer (V5). A 409 is an outcome, not an error, because its body carries the current view,
// which api/client.ts would drop. Any other refusal throws ApiError with the body's error: a 400 names the rule
// ("picks: at most 2") or no_guest, 404 is no_session, 429 is too_many_answers. A call that never reached the server
// rejects with fetch's own TypeError.
export async function putPollAnswer(
  code: string,
  body: AnswerRequest,
  language?: string | null,
): Promise<AnswerOutcome> {
  const reply = await putAnswer(code, body, language);
  return reply.stale
    ? { type: 'stale', current: reply.json as GuestPollView, ...reply.late }
    : { type: 'accepted', answer: reply.json as MyAnswer };
}

// A question (scales, ranking and the other types) is answered on the poll's routes with `values`, whole numbers whose
// order is kept. These are the shapes its phone reads and sends.

// A guest's own answer to a question: no picks, the values as they were sent, and the revision.
export type QuestionAnswer = { picks: number[]; values: number[]; revision: number };

// The poll's tally, with one number per text of the question, or null while this guest may not see results.
export type QuestionTally = PollTally & { room: (number | null)[] | null };

// GET /api/join/{code}/poll when the activity is a question.
export type GuestQuestionView = Omit<GuestPollView, 'mine' | 'tally'> & {
  mine: QuestionAnswer | null;
  tally: QuestionTally | null;
};

// The body of PUT /api/join/{code}/poll/answer for a question. `revision` is 0 for a first answer.
export type QuestionAnswerRequest = { round: string; values: number[]; revision: number };

export type QuestionAnswerOutcome =
  | { type: 'accepted'; answer: QuestionAnswer }
  | { type: 'stale'; current: GuestQuestionView; late?: true };

// getGuestPoll for a question's phone.
export function getGuestQuestion(
  code: string,
  language?: string | null,
): Promise<GuestQuestionView> {
  return getGuestPoll(code, language) as Promise<GuestQuestionView>;
}

// putPollAnswer for a question: the same outcomes and refusals, where a 400 names a values rule.
export async function putQuestionAnswer(
  code: string,
  body: QuestionAnswerRequest,
  language?: string | null,
): Promise<QuestionAnswerOutcome> {
  const reply = await putAnswer(code, body, language);
  return reply.stale
    ? { type: 'stale', current: reply.json as GuestQuestionView, ...reply.late }
    : { type: 'accepted', answer: reply.json as QuestionAnswer };
}

// The PUT both kinds of answer go through: the 200 body, or the 409's current view.
async function putAnswer(
  code: string,
  body: AnswerRequest | QuestionAnswerRequest,
  language: string | null | undefined,
): Promise<{ stale: boolean; json: unknown; late?: { late: true } }> {
  const response = await fetch(`${pollPath(code, language)}/answer`, {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.ok) return { stale: false, json: await response.json() };
  const refusal = await refusalOf(response);
  if (response.status === 409 && refusal?.error === 'stale') {
    const { current, late } = refusal as StaleAnswer;
    return { stale: true, json: receivedActivity(current), ...(late && { late: { late: true } }) };
  }
  throw new ApiError(refusal?.error ?? `Request failed (${response.status})`, response.status);
}

async function refusalOf(response: Response): Promise<{ error?: string } | null> {
  try {
    return (await response.json()) as { error?: string };
  } catch {
    return null;
  }
}
