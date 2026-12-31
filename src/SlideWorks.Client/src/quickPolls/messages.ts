import { ApiError } from '../api/client';
import type { QuickPollRefusalCode } from './types';

// What the presenter is told when a quick poll call fails (SW-619 C2). A refusal's code is never shown as it is.

export const QUICK_POLL_FAILED = "Couldn't reach SlideWorks. Try again.";

export const QUICK_POLL_REFUSAL_MESSAGES: Readonly<Record<QuickPollRefusalCode, string>> = {
  not_live: "The deck isn't live. Go live to ask the room.",
  slide_moved: 'The slide changed. Start the poll again.',
  slide_has_question: 'This slide has its own question.',
  quick_poll_open: 'A quick poll is already open. Close it first.',
  wrong_phase: 'That changed on another screen.',
  already_visible: 'The room already sees the results.',
  no_answers: 'Nobody answered this poll.',
  already_saved: 'This poll is already saved.',
};

const isRefusal = (code: string): code is QuickPollRefusalCode =>
  Object.hasOwn(QUICK_POLL_REFUSAL_MESSAGES, code);

// The message for a failed call: the refusal's sentence for a 409, the server's own words for a 400, else that
// SlideWorks couldn't be reached.
export function quickPollFailed(failure: unknown): string {
  if (failure instanceof ApiError) {
    if (failure.status === 409 && isRefusal(failure.message))
      return QUICK_POLL_REFUSAL_MESSAGES[failure.message];
    if (failure.status === 400) return failure.message;
  }
  return QUICK_POLL_FAILED;
}
