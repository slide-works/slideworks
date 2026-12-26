// The presenter's words for a question (SW-10, C9), where a poll's say "poll". The presenter window and the phone remote
// are English only. A poll's own words stay with PollPanel and PollStrip.
import type { PollAction } from '../../polls/presenter/usePollControl';
import type { QuestionAsk } from '../types';

// The buttons. The phone remote names its controls with these too.
export const QUESTION_ACTIONS: Readonly<Record<PollAction, string>> = {
  open: 'Open question',
  close: 'Close question',
  reveal: 'Reveal results',
  showAnswer: 'Show the answer',
  newRound: 'New round',
  addTime: 'Add 10 seconds',
};

// The room line while results wait for the question to close.
export const QUESTION_HIDDEN_UNTIL_CLOSE = 'Hidden from the room until the question closes.';

// Whether a guest's phone shows the room's results of this type once they have answered. A phone shows only its own
// answer on the other three, whatever the results setting says.
export const phonesShowResults = ({ type }: QuestionAsk) =>
  type === 'scales' || type === 'ranking' || type === 'points';

// A number that can reach the thousands, with its digits grouped as the slide and the phone group them.
const NUMBER = new Intl.NumberFormat('en');
export const grouped = (value: number) => NUMBER.format(value);

type Settings = {
  [T in QuestionAsk['type']]: (ask: Extract<QuestionAsk, { type: T }>, texts: number) => string;
};

const SETTINGS: Settings = {
  scales: ({ min, max }) => `${min} to ${max}`,
  ranking: ({ find }, texts) => (find === 'winner' ? 'Find one winner' : `Rank all ${texts}`),
  points: ({ voting }) => (voting === 'quadratic' ? 'Quadratic voting' : '100 points'),
  grid: (_ask, texts) => (texts === 1 ? '1 idea' : `${texts} ideas`),
  guess: ({ lowest, highest }) => `${grouped(lowest)} to ${grouped(highest)}`,
  pin: () => '1 pin',
};

// The type's own part of the settings line, before " · Live": "1 to 5", "Rank all 5".
export function questionSettings(ask: QuestionAsk, texts: number): string {
  const settings = SETTINGS[ask.type] as (ask: QuestionAsk, texts: number) => string;
  return settings(ask, texts);
}
