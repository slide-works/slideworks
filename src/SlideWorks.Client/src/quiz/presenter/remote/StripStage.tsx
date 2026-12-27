import type { ReactNode } from 'react';
import { NamesToggle } from '../panel/NamesToggle';
import { QuizButtons } from '../QuizButtons';
import type { QuizStripStageProps } from '../stageProps';
import { QUIZ_STRIP_TEST_IDS } from '../testIds';
import { QUIZ_STRIP_STAGE_TEST_IDS as IDS } from './testIds';

// Every button here is pressed by the thumb of the hand that holds the phone: each a row of its own, 48 px at least.
const BUTTONS = '[&_button]:min-h-12 [&_button]:basis-full [&_button]:text-sm';
const NAMES =
  '[&_[data-testid=quiz-strip-names]]:min-h-11 [&_[data-testid=quiz-strip-names]]:text-sm [&_[data-testid=quiz-strip-remove]]:size-11';

// A stage of the remote. The head is two lines high on every stage and whatever changes length goes under the buttons,
// so the first button stays where the thumb left it.
export function StripStage({
  stage,
  head,
  children,
}: {
  stage: QuizStripStageProps;
  head: ReactNode;
  children?: ReactNode;
}) {
  const { deckId, slide, quiz, buttons, busy, pending, onPress, onRename } = stage;
  return (
    <>
      <div className="grid h-10 min-w-0 content-center overflow-hidden leading-5">{head}</div>
      <div className={BUTTONS}>
        <QuizButtons
          buttons={buttons}
          testIds={QUIZ_STRIP_TEST_IDS}
          busy={busy}
          pending={pending}
          onPress={onPress}
        />
      </div>
      {children}
      <div className={NAMES}>
        <NamesToggle
          key={slide}
          deckId={deckId}
          slide={slide}
          count={quiz.ready}
          wall={quiz.wall}
          busy={busy}
          onRename={onRename}
          testIds={IDS}
          toggleTestId={IDS.namesToggle}
        />
      </div>
    </>
  );
}
