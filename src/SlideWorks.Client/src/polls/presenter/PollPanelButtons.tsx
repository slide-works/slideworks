import { QUESTION_ACTIONS } from '../../questions/presenter/questionWords';
import type { PollControlView } from '../types';
import { PRESENTER_CLOCK_TEST_IDS } from '../../time/testIds';
import { POLL_PANEL_TEST_IDS } from '../testIds';
import type { PollAction } from './usePollControl';

// Which of the actions the poll's phase allows (SW-6 V4), the one rule the buttons and the keys share: Open from
// draft; Close from open; Add 10 seconds while open with a time limit (a clock); Reveal while open and hidden from the room; Show answer once closed, when the poll has a
// correct answer, or a guess its real number, not yet shown; New round once closed. A real number of 0 is one.
export function availablePollActions(control: PollControlView): ReadonlySet<PollAction> {
  const available = new Set<PollAction>();
  switch (control.phase) {
    case 'draft':
      available.add('open');
      break;
    case 'open':
      available.add('close');
      if (control.clock) available.add('addTime');
      if (!control.roomSeesCounts) available.add('reveal');
      break;
    case 'closed':
      if (
        (control.settings.correct !== null || control.settings.answer !== undefined) &&
        !control.answerShown
      )
        available.add('showAnswer');
      available.add('newRound');
      break;
  }
  return available;
}

// Close stops answers, so it reads as a stop; Open and Show answer move the poll on; the rest are plain.
const TONES = {
  go: 'bg-[#2f5bea] text-white hover:bg-[#3d68f0]',
  stop: 'bg-[#4a1d24] text-[#fecaca] hover:bg-[#5c232c]',
  plain: 'bg-white/10 text-[#e2e8f0] hover:bg-white/15',
} as const;

// Each button's text on a poll and its test id, in the order they show. A question's texts are QUESTION_ACTIONS. A
// button's accessible name is its text and then what it acts on, the question.
const BUTTONS: readonly {
  action: PollAction;
  label: string;
  testId: string;
  tone: keyof typeof TONES;
}[] = [
  {
    action: 'open',
    label: 'Open poll',
    testId: POLL_PANEL_TEST_IDS.open,
    tone: 'go',
  },
  {
    action: 'close',
    label: 'Close poll',
    testId: POLL_PANEL_TEST_IDS.close,
    tone: 'stop',
  },
  {
    action: 'addTime',
    label: 'Add 10 seconds',
    testId: PRESENTER_CLOCK_TEST_IDS.add,
    tone: 'plain',
  },
  {
    action: 'reveal',
    label: 'Reveal results',
    testId: POLL_PANEL_TEST_IDS.reveal,
    tone: 'plain',
  },
  {
    action: 'showAnswer',
    label: 'Show answer',
    testId: POLL_PANEL_TEST_IDS.showAnswer,
    tone: 'go',
  },
  {
    action: 'newRound',
    label: 'New round',
    testId: POLL_PANEL_TEST_IDS.newRound,
    tone: 'plain',
  },
];

// The poll panel's controls: only those the phase allows. While a call is on its way they are disabled (aria-disabled,
// so focus stays on the button pressed), and the second click of a double click does nothing, so one press sends one
// call.
export function PollPanelButtons({
  control,
  busy,
  onAction,
}: {
  control: PollControlView;
  busy: boolean;
  onAction(action: PollAction): void;
}) {
  const available = availablePollActions(control);
  return (
    <div className="flex flex-wrap gap-2">
      {BUTTONS.filter((button) => available.has(button.action)).map((button) => {
        const label = control.ask ? QUESTION_ACTIONS[button.action] : button.label;
        return (
          <button
            key={button.action}
            type="button"
            data-testid={button.testId}
            aria-label={`${label}: ${control.question}`}
            aria-disabled={busy || undefined}
            className={`min-h-9 rounded-md px-3 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-sm font-semibold forced-colors:border-2 forced-colors:border-[ButtonText] focus-visible:outline-2 focus-visible:outline-[#8ea5ff] aria-disabled:opacity-60 ${TONES[button.tone]}`}
            onClick={(event) => {
              // The second click of a double click is ignored: the phase may have moved on under the pointer, and the
              // button now there (Close where Open was) is not the one aimed at.
              if (!busy && event.detail <= 1) onAction(button.action);
            }}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
