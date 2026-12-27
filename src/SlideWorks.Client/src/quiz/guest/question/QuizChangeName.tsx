import { useRef } from 'react';
import { useT } from '../../../i18n/useT';
import { changeMyName } from '../texts';
import { QUIZ_QUESTION_TEST_IDS as IDS } from './testIds';
import { useFocusHandOn } from './useFocusHandOn';

// "Change my name" on a waiting question. It goes when the question gets ready, and hands its focus to the heading.
export function QuizChangeName({ onClick }: { onClick(): void }) {
  const t = useT();
  const button = useRef<HTMLButtonElement>(null);
  useFocusHandOn(button);
  return (
    <button
      ref={button}
      type="button"
      data-testid={IDS.change}
      onClick={onClick}
      className="min-h-11 rounded-xl border-[1.5px] border-(--sw-grid) bg-(--sw-paper) px-3 text-[0.84375rem] font-bold"
    >
      {changeMyName(t)}
    </button>
  );
}
