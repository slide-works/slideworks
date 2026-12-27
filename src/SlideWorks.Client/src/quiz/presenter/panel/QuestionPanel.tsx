import { usePresenterTablet } from '../../../presentation/presenter/presenterLayout';
import { QuizButtons } from '../QuizButtons';
import type { QuizPanelStageProps } from '../stageProps';
import { QUIZ_PANEL_TEST_IDS } from '../testIds';
import {
  QUIZ_PANEL_STAGE_TEST_IDS as IDS,
  quizPanelCorrectTestId,
  quizPanelCountTestId,
  quizPanelRowTestId,
} from './testIds';

// A question: its text, how many have answered, a bar per answer with the right one marked, what the room sees and
// what can be done with it. Before it opens there are no answers to show.
export function QuestionPanel({
  view,
  quiz,
  buttons,
  busy,
  pending,
  onPress,
  keyHint,
}: QuizPanelStageProps) {
  // On a tablet no title can be read: a long question wraps.
  const tablet = usePresenterTablet() !== null;
  // A true-false question's options are two empty strings: each reader has their own words for them.
  const options =
    quiz.kind === 'true-false' && view.options.length > 0 ? ['True', 'False'] : view.options;
  const most = Math.max(1, ...view.counts);
  return (
    <>
      <p
        data-testid={IDS.question}
        className={`font-semibold ${tablet ? 'wrap-anywhere' : 'truncate'}`}
        title={view.question}
      >
        {view.question}
      </p>
      <p className="flex flex-wrap items-baseline gap-x-2">
        <span data-testid={IDS.answered}>
          <span className="text-2xl font-bold tabular-nums">{view.answered}</span>{' '}
          {view.answered === 1 ? 'answer' : 'answers'}
        </span>{' '}
        <span data-testid={IDS.playing} className="text-[#94a3b8]">
          of {quiz.playing} playing
        </span>
      </p>
      {options.length > 0 && (
        <ul aria-label="Answers per option" className="grid gap-1.5">
          {options.map((option, position) => {
            const count = view.counts[position] ?? 0;
            const correct = quiz.correct === position + 1;
            return (
              <li
                key={position}
                data-testid={quizPanelRowTestId(position)}
                className="grid grid-cols-[minmax(0,1fr)_minmax(3rem,6rem)_2.5rem] items-center gap-3"
              >
                <span className="min-w-0 break-words">
                  <span dir="auto">
                    {String.fromCharCode(65 + position)} · {option}
                  </span>
                  {correct && (
                    <span
                      data-testid={quizPanelCorrectTestId(position)}
                      className="font-semibold text-[#86efac]"
                    >
                      {' '}
                      (correct)
                    </span>
                  )}
                </span>
                <span
                  aria-hidden="true"
                  className="h-1.5 overflow-hidden rounded-full bg-white/10 forced-colors:h-2.5 forced-colors:border forced-colors:border-[CanvasText]"
                >
                  <span
                    className={`block h-full rounded-full forced-colors:bg-[Highlight] forced-colors:forced-color-adjust-none ${correct ? 'bg-[#4ade80]' : 'bg-[#6d8cff]'}`}
                    style={{ width: `${(count / most) * 100}%` }}
                  />
                </span>
                <span
                  data-testid={quizPanelCountTestId(position)}
                  className="text-right font-mono tabular-nums"
                >
                  {count}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {options.length > 0 && (
        <p data-testid={IDS.note} className="text-xs text-[#94a3b8]">
          {quiz.phase === 'shown'
            ? 'The room sees the answer. Phones show points and places.'
            : 'Only you see these counts and the correct answer.'}
        </p>
      )}
      <QuizButtons
        buttons={buttons}
        testIds={QUIZ_PANEL_TEST_IDS}
        busy={busy}
        pending={pending}
        onPress={onPress}
      />
      {keyHint}
    </>
  );
}
