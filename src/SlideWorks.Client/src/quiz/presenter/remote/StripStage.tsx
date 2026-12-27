import type { ReactNode } from 'react';
import { NamesToggle } from '../panel/NamesToggle';
import { QuizButtons } from '../QuizButtons';
import type { QuizStripStageProps } from '../stageProps';
import { QUIZ_STRIP_TEST_IDS } from '../testIds';
import { QUIZ_STRIP_STAGE_TEST_IDS as IDS } from './testIds';

// Every button here is pressed by the thumb of the hand that holds the phone: 48 px at least. Two share a row, so both
// are on a small phone's screen, and wrap only where large text leaves no room.
const BUTTONS =
  '[&_button]:min-h-12 [&_button]:px-2 [&_button]:text-sm [&_button:not(.basis-full)]:flex-auto';
// A phone has no tooltip, so a long name wraps, and the list takes more of the screen than the panel's.
const NAMES = [
  '[&_[data-testid=quiz-strip-names]]:min-h-11 [&_[data-testid=quiz-strip-names]]:text-sm',
  '[&_[data-testid=quiz-strip-remove]]:size-11',
  '[&_[data-testid=quiz-strip-player]]:rounded-3xl',
  '[&_[data-testid=quiz-strip-player]>span]:whitespace-normal [&_[data-testid=quiz-strip-player]>span]:wrap-anywhere',
  '[&_[role=group]]:max-h-[60dvh]',
].join(' ');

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
  // Add 10 seconds stands left of Close, so Close is not where the thumb was for Start the clock now.
  const inOrder = [...buttons].sort(
    (a, b) => Number(b.action === 'time') - Number(a.action === 'time'),
  );
  return (
    <>
      <div className="grid h-10 min-w-0 content-center overflow-hidden leading-5 [@media(max-height:600px)]:h-9 [@media(max-height:600px)]:leading-[1.125rem]">
        {head}
      </div>
      <div className={BUTTONS}>
        <QuizButtons
          buttons={inOrder}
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
