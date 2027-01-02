import { scaleOf } from '../../../questions/slides/guess/scale';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';

// The drawing's own units. It is stretched to the card's width, so its lines keep their width on screen.
const WIDTH = 1000;
const HEIGHT = 100;
const GAP = 4;

const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });

// A marked number's words, on a row of their own so that two on one spot don't cover each other. They start at their
// line, and past the middle they end at it, with the mark, drawn as the line is, on the line's side. The space beside
// them gives way where the words need it, so a number is never broken.
function Mark({ at, testId, dashed, words, value }: MarkProps) {
  const past = at > 0.5;
  const sample = (
    <span
      aria-hidden="true"
      data-sample=""
      className={`${past ? 'ml-1' : 'mr-1'} inline-block h-[1em] border-l-2 align-text-bottom ${dashed ? 'border-dashed border-ink' : 'border-accent'}`}
    />
  );
  const [first, ...rest] = words.split(' ');
  const space = (
    <span className="shrink-[1000]" style={{ flexBasis: `${(past ? 1 - at : at) * 100}%` }} />
  );
  return (
    <p data-testid={testId} className="flex font-semibold text-ink">
      {!past && space}
      <span className={`flex-1 ${past ? 'text-right' : ''}`}>
        <span className="whitespace-nowrap">
          {!past && sample}
          {first}
        </span>{' '}
        {rest.join(' ')}{' '}
        <span className="whitespace-nowrap">
          {whole.format(value)}
          {past && sample}
        </span>
      </span>
      {past && space}
    </p>
  );
}

type MarkProps = { at: number; testId: string; dashed?: boolean; words: string; value: number };

// The spread of the guesses, the middle one and, if the presenter showed it, the real number (T3 of the mock-up).
export function Guess({ answers }: KindProps<'guess'>) {
  const { lowest, highest, bins, middle, real } = answers;
  const { at, span } = scaleOf(lowest, highest, bins);
  const tallest = Math.max(1, ...bins.map((bin) => bin.count));
  const within = (value: number) => Math.min(1, Math.max(0, at(value)));
  // With a bin for each number, the lowest and the highest stand under their own bars.
  const single = bins.every((bin) => bin.from === bin.to);
  const under = (share: number) => (single ? { minWidth: `${share * 100}%` } : undefined);
  const line = (value: number) => {
    const x = Math.min(WIDTH - 1, Math.max(1, within(value) * WIDTH));
    return { x1: x, x2: x, y1: 0, y2: HEIGHT, strokeWidth: 2, vectorEffect: 'non-scaling-stroke' };
  };

  return (
    <div data-testid={IDS.guess} className="text-meta">
      {middle !== null && (
        <Mark at={within(middle)} testId={IDS.guessMiddle} words="Middle guess" value={middle} />
      )}
      {real !== undefined && (
        <Mark at={within(real)} testId={IDS.guessReal} dashed words="Real number" value={real} />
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
        <span className="text-center whitespace-nowrap" style={under(span(bins[0]).right)}>
          {whole.format(lowest)}
        </span>
        <span
          className="ml-auto text-center whitespace-nowrap"
          style={under(1 - span(bins[bins.length - 1]).left)}
        >
          {whole.format(highest)}
        </span>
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
