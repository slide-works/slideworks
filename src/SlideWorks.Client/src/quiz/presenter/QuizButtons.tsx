import type { QuizActionId, QuizButton } from './quizActions';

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
  onPress,
}: {
  buttons: QuizButton[];
  testIds: Readonly<Record<QuizActionId, string>>;
  busy: boolean;
  onPress(button: QuizButton): void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {buttons.map((button) => (
        <button
          // The label too, so a button that takes another's place is a new one and never takes its tap's focus.
          key={`${button.action}:${button.label}`}
          type="button"
          data-testid={testIds[button.action]}
          aria-busy={busy || undefined}
          className={`${BASE} flex-1 ${TONES[button.tone]}`}
          onClick={() => onPress(button)}
        >
          {button.label}
        </button>
      ))}
    </div>
  );
}
