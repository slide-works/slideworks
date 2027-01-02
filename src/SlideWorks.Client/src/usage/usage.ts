import { findings } from '@shiplean/findings';
import type { MeView } from '../api/types';

// The only file that uses @shiplean/findings (SW-2307). It counts which features people use. A count carries a fixed name
// and, for some, a fixed word; never a title, an email or anything a person typed.

// What is counted, each after the server has done it.
type UsageCount =
  'deck.created' | 'deck.exported' | 'deck.shared' | 'talk.started' | 'quick_poll.started';

let sending = false;

// Called with GET /api/me's usage on every page behind the sign-in gate: null (counts are off, or nobody is signed in)
// stops them.
export function startUsage(usage: MeView['usage']) {
  sending = usage !== null;
  // The name is the same as the server's (UsageSettings.APP), so both land in one app.
  if (usage !== null) findings.start({ app: 'SlideWorks', ...usage });
}

export function countUse(name: UsageCount, tags?: Record<string, string>) {
  if (sending) findings.track(name, undefined, tags);
}
