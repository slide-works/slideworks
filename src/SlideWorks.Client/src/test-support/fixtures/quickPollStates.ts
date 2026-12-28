// SW-619's quick poll samples (src/contracts/screens/quick-polls.json) as typed fixtures. Each call returns a fresh copy,
// so a test may change its own.
import quickPollsJson from '@contracts/screens/quick-polls.json' with { type: 'json' };
import type { PollActivity, PollControlView } from '../../polls/types';
import type {
  DeckQuickPolls,
  QuickPollItem,
  QuickPollList,
  QuickPollRefusal,
  QuickPollSize,
  QuickPollView,
  QuickPreset,
  QuickSaved,
  SaveQuickPoll,
  StartQuickPoll,
} from '../../quickPolls/types';
import type { Widen } from './widen';

// open is the room seeing results as they come (Number: after Reveal), hidden is open with the results held back.
export type QuickPollPhaseSample = 'open' | 'hidden' | 'closed';

type ByPreset<T> = Record<QuickPreset, Widen<T>>;

const SAMPLES = quickPollsJson satisfies {
  requests: Record<string, Widen<StartQuickPoll> | Widen<QuickPollSize> | Widen<SaveQuickPoll>>;
  open: ByPreset<QuickPollView>;
  hidden: ByPreset<QuickPollView>;
  closed: ByPreset<QuickPollView>;
  small: Widen<QuickPollView>;
  newRound: Widen<QuickPollView>;
  dismissed: Widen<QuickPollView>;
  saved: Record<'waiting' | 'slide', Widen<QuickPollView>>;
  activity: Record<QuickPollPhaseSample, ByPreset<PollActivity>>;
  items: Record<QuickSaved, Widen<QuickPollItem>>;
  list: Widen<QuickPollList>;
  emptyList: Widen<QuickPollList>;
  results: {
    slide: Widen<DeckQuickPolls>;
    slideWithoutPoll: Widen<DeckQuickPolls>;
    deck: Widen<DeckQuickPolls>;
  };
  invalid: { error: string }[];
  refusals: Widen<QuickPollRefusal>[];
  notFound: { error: string };
};

const copy = <T>(value: unknown) => structuredClone(value) as T;

// The presenter's view of a quick poll.
export function quickPollControl(
  preset: QuickPreset = 'yesNo',
  phase: QuickPollPhaseSample = 'open',
  overrides: Partial<PollControlView> = {},
): PollControlView {
  return { ...copy<QuickPollView>(SAMPLES[phase][preset]).poll, ...overrides };
}

// The view after Make it small, after New round, when dismissed (the gone event's), and saved.
export function quickPollControlState(
  state: 'small' | 'newRound' | 'dismissed' | 'waiting' | 'slide',
): PollControlView {
  const view = state === 'waiting' || state === 'slide' ? SAMPLES.saved[state] : SAMPLES[state];
  return copy<QuickPollView>(view).poll;
}

// audienceState.activity for a quick poll.
export function quickPollActivity(
  preset: QuickPreset = 'yesNo',
  phase: QuickPollPhaseSample = 'open',
  overrides: Partial<PollActivity> = {},
): PollActivity {
  return { ...copy<PollActivity>(SAMPLES.activity[phase][preset]), ...overrides };
}

export const quickPollItem = (saved: QuickSaved = 'none') =>
  copy<QuickPollItem>(SAMPLES.items[saved]);

export const quickPollList = (sample: 'list' | 'emptyList' = 'list') =>
  copy<QuickPollList>(SAMPLES[sample]);
