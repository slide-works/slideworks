import { ApiError } from '../../api/client';
import type { PollRefusalCode } from '../types';
import type { PollAction } from './usePollControl';

// What the presenter is told when a poll call fails (SW-6 V8). A refusal's code is never shown as it is: each one says
// what happened and what to do next. Shared by the poll panel and the phone remote's strip through usePollControl.

export const POLL_READ_FAILED =
  "Couldn't load this slide's poll. Check your connection; it loads again when you move or reconnect.";

// The deck's audience watch (which carries the poll's live updates) failed: what the panel shows is the last read, not
// live. Shown only on a slide with a poll.
export const POLL_WATCH_FAILED =
  "Live poll updates aren't reaching this window, so these counts may be out of date. It keeps trying, and tries again when you change slides.";

// Each refusal code (V4) as a sentence. The provider reads the poll again after one, so the buttons already show what
// can be done now.
export const POLL_REFUSAL_MESSAGES: Readonly<Record<PollRefusalCode, string>> = {
  not_live: "The deck isn't live, so the poll can't open. Go live first, then open it.",
  wrong_phase: 'The poll had already moved on. The buttons now show what you can do.',
  another_poll_open: 'A poll on another slide is still open. Close it first, then open this one.',
  already_visible: 'The room already sees these results.',
  no_correct: 'This poll has no correct answer to show.',
};

const ACTION_NAMES: Readonly<Record<PollAction, string>> = {
  open: 'open the poll',
  close: 'close the poll',
  reveal: 'reveal the results',
  showAnswer: 'show the answer',
  newRound: 'start a new round',
  addTime: 'add 10 seconds',
};

const isRefusal = (code: string): code is PollRefusalCode =>
  Object.hasOwn(POLL_REFUSAL_MESSAGES, code);

// The message for a failed action: the refusal's sentence for a 409, else what went wrong and what to do.
export function pollActionFailed(action: PollAction, failure: unknown): string {
  const what = `Couldn't ${ACTION_NAMES[action]}.`;
  if (!(failure instanceof ApiError)) return `${what} Check your connection and try again.`;
  // Refused once the round has closed or its time is up, which the server can know before this window does.
  if (action === 'addTime' && failure.status === 409 && failure.message === 'wrong_phase')
    return `${what} The time was up or the poll had closed.`;
  if (failure.status === 409 && isRefusal(failure.message))
    return POLL_REFUSAL_MESSAGES[failure.message];
  if (failure.status === 409)
    return `${what} The poll had changed. The buttons now show what you can do.`;
  if (failure.status === 404) return `${what} This slide has no poll any more.`;
  if (failure.status === 403)
    return `${what} Only people who can present this deck can run its polls.`;
  return `${what} Try again in a moment.`;
}

// A message above, for a question (SW-10, C9): "question" wherever it says "poll". The provider words a failure without
// knowing which it is, so the panel and the strip do this as they show it. Every message is this file's own sentence,
// with nothing a person typed in it. The round open on another slide may be either, and the refusal doesn't say which.
// Of the questions only a guess has an answer to show: its real number.
export const inQuestionWords = (message: string): string => {
  if (message === POLL_REFUSAL_MESSAGES.another_poll_open)
    return 'A question or poll on another slide is still open. Close it first, then open this one.';
  if (message === POLL_REFUSAL_MESSAGES.no_correct)
    return 'This question has no real number to show.';
  return message.replace(/\bpoll(?=s?\b)/g, 'question');
};
