import { useContext } from 'react';
import { createPortal } from 'react-dom';
import type { QuizActionId, QuizButton } from './quizActions';
import { QuizFootContext } from './QuizFootContext';
import { QuizHeldContext } from './QuizHeldContext';
import { QUIZ_PENDING, type QuizCallId } from './quizMessages';

const BASE =
  'min-h-11 rounded-[9px] border px-3 py-1.5 text-center text-xs leading-tight font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300 aria-busy:opacity-60 forced-colors:border-2';

const TONES: Readonly<Record<QuizButton['tone'], string>> = {
  primary: 'border-transparent bg-[#3b5bdb] text-white',
  stop: 'border-red-300/40 bg-red-600/25 text-red-200',
  plain: 'border-white/10 bg-white/10 text-slate-100',
  quiet: 'border-transparent basis-full text-[#94a3b8] underline',
};

// A stage's buttons, in the panel or the remote, each with its surface's test id.
export function QuizButtons({
  buttons,
  testIds,
  busy,
  pending = null,
  onPress,
}: {
  buttons: QuizButton[];
  testIds: Readonly<Record<QuizActionId, string>>;
  busy: boolean;
  // The call on its way: its button says so.
  pending?: QuizCallId | null;
  onPress(button: QuizButton): void;
}) {
  const held = useContext(QuizHeldContext);
  const foot = useContext(QuizFootContext);
  const row = (
    <div className={`flex flex-wrap ${foot === undefined ? 'gap-1.5' : 'gap-2'}`}>
      {buttons.map((button) => (
        <button
          // The label too, so a button that takes another's place is a new one and never takes its tap's focus.
          key={`${button.action}:${button.label}`}
          type="button"
          data-testid={testIds[button.action]}
          aria-busy={busy || undefined}
          // Not `disabled`, which would drop the focus of the button that was pressed.
          aria-disabled={busy || held || undefined}
          className={`${BASE} flex-1 ${TONES[button.tone]}`}
          // A double click's second lands on whatever has taken the button's place.
          onClick={(event) => {
            if (event.detail <= 1) onPress(button);
          }}
        >
          {(pending === button.action && QUIZ_PENDING[pending]) || button.label}
        </button>
      ))}
    </div>
  );
  if (foot === undefined) return row;
  return foot === null ? null : createPortal(row, foot);
}
