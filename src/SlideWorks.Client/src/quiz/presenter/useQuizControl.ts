import { useContext, useEffect, useRef, useState } from 'react';
import { PollControlSendContext, usePollControl } from '../../polls/presenter/usePollControl';
import type { PollControlView } from '../../polls/types';
import {
  addQuizTime,
  closeQuizQuestion,
  playQuizAgain,
  replayQuizQuestion,
  showQuizAnswer,
  startQuizQuestion,
} from '../api';
import type { QuizActionRequest, QuizControl } from '../types';
import { quizActions, type QuizActionId, type QuizActions, type QuizButton } from './quizActions';
import { quizActionFailed } from './quizMessages';
import { useQuizShow } from './QuizShowContext';

const ON_QUESTION: Readonly<
  Record<
    'start' | 'close' | 'time' | 'answer' | 'replay',
    (deckId: string, slide: number, at: QuizActionRequest) => Promise<PollControlView>
  >
> = {
  start: startQuizQuestion,
  close: closeQuizQuestion,
  time: addQuizTime,
  answer: showQuizAnswer,
  replay: replayQuizQuestion,
};

// A button waiting for its yes, with where the quiz stood when it was asked.
type Asked = { button: QuizButton; run: string; step: number; phase: QuizControl['phase'] };

export type QuizControlValue = {
  // The quiz slide's view, and its `quiz`: null with no live session or no run yet.
  view: PollControlView | null;
  quiz: QuizControl | null;
  buttons: QuizButton[];
  // What P and A do now (none while a request is on its way), and doing it.
  keys: QuizActions['keys'];
  run(action: QuizActionId): void;
  busy: boolean;
  error: string | null;
  // Does a button's action, asking first where it has to.
  press(button: QuizButton): void;
  // The question to ask before doing the button that was pressed, or null.
  asking: QuizButton | null;
  confirm(): void;
  cancel(): void;
};

// The presenter's quiz controls, for the panel and the phone remote alike. One request at a time. A move is to a
// numbered step, so a second press before the view has caught up moves nowhere further.
export function useQuizControl(deckId: string): QuizControlValue {
  const { control: view, error } = usePollControl(deckId);
  const send = useContext(PollControlSendContext);
  if (send === null) throw new Error('useQuizControl needs a PollControlLive');
  const show = useQuizShow();
  const latestShow = useRef(show);
  useEffect(() => {
    latestShow.current = show;
  });
  const [busy, setBusy] = useState(false);
  // The same, read synchronously, so two presses before a render send one call.
  const sending = useRef(false);
  const [asked, setAsked] = useState<Asked | null>(null);

  const quiz = view?.quiz ?? null;
  const actions = quiz === null ? null : quizActions(quiz, show.steps);

  // A question asked about a quiz that has moved since is dropped, not answered.
  const stands =
    asked !== null &&
    quiz !== null &&
    asked.run === quiz.run &&
    asked.step === quiz.step &&
    asked.phase === quiz.phase;
  if (asked !== null && !stands) setAsked(null);

  const run = async (action: QuizActionId) => {
    if (view === null || quiz === null) return;
    if (action === 'next') {
      show.toStep(quiz.step + 1);
      return;
    }
    if (sending.current) return;
    const at = view.slide;
    let call: () => Promise<PollControlView>;
    if (action === 'again') call = () => playQuizAgain(deckId, at, quiz.run);
    else {
      const { question } = quiz;
      if (question === null) return;
      call = () => ON_QUESTION[action](deckId, at, { run: quiz.run, question });
    }
    sending.current = true;
    setBusy(true);
    const answered = await send(at, call, (failure) => quizActionFailed(action, failure));
    sending.current = false;
    setBusy(false);
    // The new run starts on the start screen. A presenter who has left the slide stays where they are.
    if (answered && action === 'again' && latestShow.current.slide === at)
      latestShow.current.toStep(0);
  };

  return {
    view,
    quiz,
    buttons: actions?.buttons ?? [],
    keys: busy || actions === null ? {} : actions.keys,
    run: (action) => void run(action),
    busy,
    error,
    press(button) {
      if (button.confirm === undefined) void run(button.action);
      else if (quiz !== null)
        setAsked({ button, run: quiz.run, step: quiz.step, phase: quiz.phase });
    },
    asking: stands ? asked.button : null,
    confirm() {
      if (!stands) return;
      setAsked(null);
      void run(asked.button.action);
    },
    cancel: () => setAsked(null),
  };
}
