import { useT } from '../../../i18n/useT';
import type { QuestionBodyProps } from '../bodies';
import { seenResults } from '../seenResults';
import { guessOnPhone, middleGuess, realNumber, wholeNumber } from '../texts';
import styles from './GuessBody.module.css';
import { scaleOf, ticksOf, WIDTH, type Tick } from './scale';
import { GUESS_SLIDE_TEST_IDS as IDS } from './testIds';

// Space between two bars, on each side, in canvas px.
const BAR_GAP = 5;
// The least a bar is wide, so that a narrow last bin doesn't read as a border.
const BAR_LEAST = 14;
// The height above the bars that the real number's words stand in.
const WORDS_BAND = 124;
// Past this share of the width the real number's words stand left of its line.
const WORDS_TURN = 0.6;

const percent = (share: number) => `${share * 100}%`;

function tickPlace({ at, anchor }: Tick) {
  if (anchor === 'start') return { left: 0 };
  if (anchor === 'end') return { right: 0 };
  return { left: percent(at), transform: 'translateX(-50%)' };
}

// The guess slide's body (SW-10, C7): the spread of the guesses and the middle one, and among them the real number once
// it is shown. With nothing to draw it asks the room to guess.
export function GuessBody({ slots, screen }: QuestionBodyProps<'guess'>) {
  const t = useT();
  const { lowest, highest } = slots;
  // The real number is read here and nowhere else, and only once it is shown (C6).
  const answer = screen?.answerShown ? screen.answer : undefined;
  // A shown number is marked even when nobody guessed: the bins are then all empty.
  const unguessed =
    answer !== undefined && screen?.results?.type === 'guess' ? screen.results : null;
  const results = seenResults(screen, 'guess') ?? unguessed;
  if (results === null)
    return (
      <p data-testid={IDS.invite} className={styles.invite}>
        {guessOnPhone(t, lowest, highest)}
      </p>
    );

  const { bins, middle } = results;
  const { at, span } = scaleOf(lowest, highest, bins);
  const tallest = Math.max(1, ...bins.map((bin) => bin.count));
  const answerAt = answer === undefined ? 0 : at(answer);

  return (
    <div className={styles.guess}>
      {middle === null ? null : (
        <p data-testid={IDS.middle} className={styles.middle}>
          {middleGuess(t, middle)}
        </p>
      )}
      <div className={styles.plot}>
        {bins.map((bin) => {
          if (bin.count === 0) return null;
          const { left, right } = span(bin);
          // A narrow last bin keeps most of its width, and grows to the left when that is too little to see.
          const gap = Math.min(BAR_GAP, (right - left) * WIDTH * 0.1);
          return (
            <span
              key={bin.from}
              data-testid={IDS.bar}
              aria-hidden="true"
              className={answer === undefined ? styles.bar : `${styles.bar} ${styles.faded}`}
              style={{
                right: `calc(${percent(1 - right)} + ${gap}px)`,
                width: `max(${BAR_LEAST}px, ${percent(right - left)} - ${2 * gap}px)`,
                height: `calc((100% - ${WORDS_BAND}px) * ${bin.count / tallest})`,
              }}
            />
          );
        })}
        {answer === undefined ? null : (
          <>
            <span
              data-testid={IDS.line}
              aria-hidden="true"
              className={styles.line}
              style={{ left: `clamp(0px, ${percent(answerAt)} - 4.5px, 100% - 9px)` }}
            />
            <p
              data-testid={IDS.real}
              className={styles.real}
              style={
                answerAt <= WORDS_TURN
                  ? { left: `calc(${percent(answerAt)} + 16px)` }
                  : { right: `calc(${percent(1 - answerAt)} + 16px)`, textAlign: 'right' }
              }
            >
              <b className={styles.number}>{wholeNumber(t, answer)}</b>
              <span className={styles.words}>{realNumber(t)}</span>
            </p>
          </>
        )}
      </div>
      <div data-testid={IDS.axis} aria-hidden="true" className={styles.axis}>
        {ticksOf(lowest, highest, at, (value) => wholeNumber(t, value)).map((tick) => (
          <span
            key={tick.value}
            data-testid={IDS.tick}
            className={styles.tick}
            style={tickPlace(tick)}
          >
            {tick.text}
          </span>
        ))}
      </div>
    </div>
  );
}
