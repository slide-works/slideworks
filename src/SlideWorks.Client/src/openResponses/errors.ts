import type { TFunction } from '@slideworks/core/i18n';

// The refusals that mean the phone's copy of the round is out of date, so the hook reads it again.
export const OPEN_RESPONSE_REREAD: readonly string[] = ['stale', 'wrong_phase', 'too_late'];

// The sentence a guest sees for each error code the open-response routes refuse with (SW-8 D3, D4). The codes are the
// server's OpenTextRules codes and the rate limit's. A network failure, or a refusal this page has no words for, gets
// the generic sentence.
export function openResponseErrorSentence(code: string | undefined, t: TFunction): string {
  switch (code) {
    case 'required':
      return t('Type something first.');
    case 'too_many_words':
      return t('Send at most 3 words.');
    case 'word_too_long':
      return t('Each word can be at most 25 characters.');
    case 'text_too_long':
      return t('Your answer can be at most 200 characters.');
    case 'profane':
      return t('That word isn’t allowed here. Try a different one.');
    case 'too_many_answers':
      return t('You’re sending too fast. Wait a moment and try again.');
    case 'stale':
      return t('The question moved on. Check it and send again.');
    case 'wrong_phase':
      return t('This question isn’t taking answers right now.');
    default:
      return t('That didn’t go through. Try again.');
  }
}
