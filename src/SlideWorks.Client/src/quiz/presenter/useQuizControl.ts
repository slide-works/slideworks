import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePresenterTablet } from '../../presentation/presenter/presenterLayout';
import { PollControlSendContext, usePollControl } from '../../polls/presenter/usePollControl';
import type { PollControlView } from '../../polls/types';
import {
  addQuizTime,
  closeQuizQuestion,
  playQuizAgain,
  renameQuizPlayer,
  replayQuizQuestion,
  showQuizAnswer,
  startQuizQuestion,
} from '../api';
import type { QuizActionRequest, QuizControl } from '../types';
import { quizActions, type QuizActionId, type QuizActions, type QuizButton } from './quizActions';
import { quizActionFailed, type QuizCallId } from './quizMessages';
import { useQuizShow } from './QuizShowContext';
import { CALL_LIMIT_MS, within } from './within';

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

// How long presses and keys are ignored after a press and after the quiz moves, so that one aimed at what was there
// doesn't do what has taken its place: the second click of a double click, or a click as a question opens by itself.
export const GUARD_MS = 500;

// Longer after a question that opened by itself, as its 3 s ran out: Close is then where Start the clock now was, under
// a thumb that was on its way there. Another device's early start counts too.
export const OPENED_GUARD_MS = 1000;

// A button waiting for its yes, with where the quiz stood when it was asked.
type Asked = { button: QuizButton; run: string; step: number; phase: QuizControl['phase'] };

export type QuizControlValue = {
  // The quiz slide's view, and its `quiz`: null with no live session or no run yet.
  view: PollControlView | null;
  quiz: QuizControl | null;
  buttons: QuizButton[];
  // What P and A do now, and doing it.
  keys: QuizActions['keys'];
  run(action: QuizActionId): void;
  busy: boolean;
  // No press or key acts yet: a press was just made, or the quiz has just moved.
  held: boolean;
  // Holds them off as a move of the quiz does, when buttons have just come under a finger.
  hold(): void;
  // The call on its way, if any.
  pending: QuizCallId | null;
  error: string | null;
  // Does a button's action, asking first where it has to.
  press(button: QuizButton): void;
  // The question to ask before doing the button that was pressed, or null.
  asking: QuizButton | null;
  confirm(): void;
  cancel(): void;
  // Gives the player a suggested name in place of theirs. Resolves to whether it did; a failure sets `error`.
  rename(player: string): Promise<boolean>;
};

// The call that holds off the next one: what it does, and the run, step and phase it was made for. `left` is set when
// the quiz leaves them, which lets go of the call.
type Sent = { action: QuizCallId; from: string | null; left: boolean };

// The presenter's quiz controls, for the panel and the phone remote alike. One request at a time. A move is to a
// numbered step, and only from the step the view is of, so it never goes back over a move the view hasn't caught up
// with. A call holds off the next one only while the quiz stands where it was made and for 10 s, as does the read that
// follows a failure.
export function useQuizControl(deckId: string): QuizControlValue {
  const tablet = usePresenterTablet() !== null;
  const { control: view, error } = usePollControl(deckId);
  const send = useContext(PollControlSendContext);
  if (send === null) throw new Error('useQuizControl needs a PollControlLive');
  const show = useQuizShow();
  const latestShow = useRef(show);
  useEffect(() => {
    latestShow.current = show;
  });
  const [sent, setSent] = useState<Sent | null>(null);
  // The same, read synchronously, so two presses before a render send one call.
  const sending = useRef<Sent | null>(null);
  const [asked, setAsked] = useState<Asked | null>(null);
  // Counts what the presenter has done: the calls they sent and their moves in the talk. Its going away counts too, as
  // when they leave the quiz's slide.
  const acted = useRef(0);
  useLayoutEffect(
    () => () => {
      acted.current += 1;
    },
    [show.slide, show.step],
  );

  const quiz = view?.quiz ?? null;
  const actions = quiz === null ? null : quizActions(quiz, show.steps);

  // Read synchronously by a press, and as state so the buttons can say it.
  const guarded = useRef(false);
  const [held, setHeld] = useState(false);
  const guardTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const guard = useCallback((ms = GUARD_MS) => {
    guarded.current = true;
    setHeld(true);
    clearTimeout(guardTimer.current);
    guardTimer.current = setTimeout(() => {
      guarded.current = false;
      setHeld(false);
    }, ms);
  }, []);
  useEffect(() => () => clearTimeout(guardTimer.current), []);
  // A new run, step or phase under the thumb (not the first one seen). A layout effect, so it is armed as the new
  // buttons appear.
  const moved = view !== null && quiz !== null ? `${quiz.run}:${quiz.step}:${quiz.phase}` : null;
  const lastMoved = useRef(moved);
  // The `moved` of the opening this device asked for with Start the clock now.
  const startedEarly = useRef<string | null>(null);
  if (sent !== null && sent.from !== moved) setSent(null);
  const pending = sent !== null && sent.from === moved ? sent.action : null;
  const busy = pending !== null;
  useLayoutEffect(() => {
    if (sending.current !== null && sending.current.from !== moved) {
      sending.current.left = true;
      sending.current = null;
    }
    if (moved === null) return;
    const last = lastMoved.current;
    if (last !== null && last !== moved) {
      const opened =
        moved.endsWith(':open') &&
        [':ready', ':waiting'].some((from) => last === moved.replace(/:open$/, from));
      guard(opened && startedEarly.current !== moved ? OPENED_GUARD_MS : GUARD_MS);
      startedEarly.current = null;
    }
    lastMoved.current = moved;
  }, [moved, guard]);

  // One call at a time; false when another is on its way or this one failed. A call the quiz has moved on from fails
  // without a word. Its answer, if one comes, is still taken: views are ordered, so it can't take the quiz back.
  const request = async (at: number, action: QuizCallId, call: () => Promise<PollControlView>) => {
    if (sending.current !== null) return false;
    const mine: Sent = { action, from: moved, left: false };
    sending.current = mine;
    acted.current += 1;
    setSent(mine);
    const free = () => {
      if (sending.current !== mine) return;
      sending.current = null;
      setSent(null);
    };
    let readLimit: ReturnType<typeof setTimeout> | undefined;
    const answered = await send(
      at,
      () => within(call),
      (failure) => {
        // The view is read again after a failure; a read that hangs holds nothing off past the same limit.
        readLimit = setTimeout(free, CALL_LIMIT_MS);
        return mine.left ? null : quizActionFailed(action, failure);
      },
    );
    clearTimeout(readLimit);
    free();
    return answered;
  };

  // A press or a key that may act now, which holds off the next one.
  const take = () => {
    if (guarded.current || sending.current !== null) return false;
    guard();
    return true;
  };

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
      if (show.step === quiz.step) show.toStep(quiz.step + 1);
      return;
    }
    const at = view.slide;
    let call: () => Promise<PollControlView>;
    if (action === 'again') call = () => playQuizAgain(deckId, at, quiz.run);
    else {
      const { question } = quiz;
      if (question === null) return;
      call = () => ON_QUESTION[action](deckId, at, { run: quiz.run, question });
    }
    const early = action === 'start' && quiz.phase === 'ready';
    if (early) startedEarly.current = `${quiz.run}:${quiz.step}:open`;
    const answer = request(at, action, call);
    const since = acted.current;
    const answered = await answer;
    // A start that failed leaves the question to open by itself.
    if (early && !answered) startedEarly.current = null;
    // The new run starts on the start screen, even when its view arrived before the answer. A presenter who has sent
    // or moved anything since stays where they are.
    if (answered && action === 'again' && acted.current === since) latestShow.current.toStep(0);
  };

  return {
    view,
    quiz,
    buttons: actions?.buttons ?? [],
    keys: actions?.keys ?? {},
    run: (action) => {
      if (take()) void run(action);
    },
    busy,
    held,
    hold: guard,
    pending,
    error,
    press(button) {
      if (!take()) return;
      if (button.confirm === undefined) void run(button.action);
      else if (quiz !== null)
        setAsked({ button, run: quiz.run, step: quiz.step, phase: quiz.phase });
    },
    asking: stands ? asked.button : null,
    confirm() {
      // The yes is a press too: nothing that takes its place is pressed by the same hand.
      guard();
      if (!stands) return;
      setAsked(null);
      void run(asked.button.action);
    },
    cancel: () => {
      // On a tablet the second tap of a double tap on Cancel would land on what is under the question.
      if (tablet) guard();
      setAsked(null);
    },
    rename: (player) =>
      view === null
        ? Promise.resolve(false)
        : request(view.slide, 'rename', () => renameQuizPlayer(deckId, view.slide, player)),
  };
}
