// SW-619's quick word cloud and short text samples (`quickOpen` in src/contracts/screens/quick-polls.json) as typed
// fixtures. Each call returns a fresh copy, so a test may change its own.
import quickPollsJson from '@contracts/screens/quick-polls.json' with { type: 'json' };
import type {
  EntryChangeRequest,
  OpenResponseControlView,
  OpenTextEvent,
  WordCloudEvent,
} from '../../openResponses/types';
import type { PollActivity } from '../../polls/types';
import type { QuickOpenPreset, QuickPollView, StartQuickPoll } from '../../quickPolls/types';
import type { Widen } from './widen';

// hidden has one entry hidden; blank has no question typed and no answers yet; newRound is round 2 after a closed one.
export type QuickOpenViewSample = 'open' | 'hidden' | 'closed' | 'dismissed' | 'blank' | 'newRound';

// presenter and room are the same moment with one entry hidden; gone is the event of a dismissed one.
export type QuickOpenEventSample = 'presenter' | 'room' | 'gone';

export type QuickOpenActivitySample = 'open' | 'closed' | 'blank' | 'newRound';

type OpenAnswer = Extract<QuickPollView, { open: unknown }>;

type OpenEventOf = { cloud: WordCloudEvent; text: OpenTextEvent };

type Samples<P extends QuickOpenPreset> = {
  views: Record<QuickOpenViewSample, Widen<OpenAnswer>>;
  events: Record<QuickOpenEventSample, Widen<OpenEventOf[P]>>;
  activity: Record<QuickOpenActivitySample, Widen<PollActivity>>;
};

const SAMPLES = quickPollsJson.quickOpen satisfies {
  requests: Record<string, Widen<StartQuickPoll> | Widen<EntryChangeRequest>>;
  cloud: Samples<'cloud'>;
  text: Samples<'text'>;
};

const copy = <T>(value: unknown) => structuredClone(value) as T;

// What a quick poll action answers.
export const quickOpenAnswer = (
  preset: QuickOpenPreset = 'cloud',
  state: QuickOpenViewSample = 'open',
) => copy<OpenAnswer>(SAMPLES[preset].views[state]);

// The presenter's view, as GET .../slides/{slide}/response answers it (a dismissed one is a 404 there).
export function quickOpenControl(
  preset: QuickOpenPreset = 'cloud',
  state: QuickOpenViewSample = 'open',
  overrides: Partial<OpenResponseControlView> = {},
): OpenResponseControlView {
  return { ...quickOpenAnswer(preset, state).open, ...overrides } as OpenResponseControlView;
}

export const quickOpenEvent = <P extends QuickOpenPreset>(
  preset: P,
  sample: QuickOpenEventSample = 'presenter',
) => copy<OpenEventOf[P]>(SAMPLES[preset].events[sample]);

// audienceState.activity for a quick word cloud or short text.
export function quickOpenActivity(
  preset: QuickOpenPreset = 'cloud',
  sample: QuickOpenActivitySample = 'open',
  overrides: Partial<PollActivity> = {},
): PollActivity {
  return { ...copy<PollActivity>(SAMPLES[preset].activity[sample]), ...overrides };
}
