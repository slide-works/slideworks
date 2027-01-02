import { scaleOf } from '../../../questions/slides/guess/scale';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';

// The drawing's own units. It is stretched to the card's width, so its lines keep their width on screen.
const WIDTH = 1000;
const HEIGHT = 100;
const GAP = 4;

const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });

// A marked number's words, on a row of their own so that two on one spot don't cover each other. They start at their
// line, and past the middle they end at it. The mark beside them is drawn as the line is.
function Mark({ at, testId, dashed, text }: MarkProps) {
  const past = at > 0.5;
  return (
    <p
      data-testid={testId}
      className={`wrap-anywhere font-semibold text-ink ${past ? 'text-right' : ''}`}
      style={past ? { marginRight: `${(1 - at) * 100}%` } : { marginLeft: `${at * 100}%` }}
    >
      <span
        aria-hidden="true"
        className={`mr-1 inline-block h-[1em] border-l-2 align-text-bottom ${dashed ? 'border-dashed border-ink' : 'border-accent'}`}
      />
      {text}
    </p>
  );
}

type MarkProps = { at: number; testId: string; dashed?: boolean; text: string };

// The spread of the guesses, the middle one and, if the presenter showed it, the real number (T3 of the mock-up).
export function Guess({ answers }: KindProps<'guess'>) {
  const { lowest, highest, bins, middle, real } = answers;
  const { at, span } = scaleOf(lowest, highest, bins);
  const tallest = Math.max(1, ...bins.map((bin) => bin.count));
  const within = (value: number) => Math.min(1, Math.max(0, at(value)));
  const line = (value: number) => {
    const x = Math.min(WIDTH - 1, Math.max(1, within(value) * WIDTH));
    return { x1: x, x2: x, y1: 0, y2: HEIGHT, strokeWidth: 2, vectorEffect: 'non-scaling-stroke' };
  };

  return (
    <div data-testid={IDS.guess} className="text-meta">
      {middle !== null && (
        <Mark
          at={within(middle)}
          testId={IDS.guessMiddle}
          text={`Middle guess ${whole.format(middle)}`}
        />
      )}
      {real !== undefined && (
        <Mark
          at={within(real)}
          testId={IDS.guessReal}
          dashed
          text={`Real number ${whole.format(real)}`}
        />
      )}
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        className="mt-1 block h-20 w-full"
      >
        {bins.map((bin) => {
          const { left, right } = span(bin);
          const height = (bin.count / tallest) * HEIGHT;
          return (
            <rect
              key={bin.from}
              className="fill-accent-pale"
              x={left * WIDTH + GAP}
              y={HEIGHT - height}
              width={Math.max(GAP, (right - left) * WIDTH - 2 * GAP)}
              height={height}
            />
          );
        })}
        {middle !== null && <line {...line(middle)} className="stroke-accent" />}
        {real !== undefined && (
          <line {...line(real)} className="stroke-ink" strokeDasharray="6 4" />
        )}
      </svg>
      <p aria-hidden="true" className="flex flex-wrap justify-between gap-x-3 text-ink-muted">
        <span>{whole.format(lowest)}</span>
        <span>{whole.format(highest)}</span>
      </p>
      <ul className="sr-only" aria-label="Guesses">
        {bins.map(({ from, to, count }) => (
          <li key={from} data-testid={IDS.guessBin}>
            {from === to ? whole.format(from) : `${whole.format(from)} to ${whole.format(to)}`}:{' '}
            {whole.format(count)} {count === 1 ? 'guess' : 'guesses'}
          </li>
        ))}
      </ul>
    </div>
  );
}
