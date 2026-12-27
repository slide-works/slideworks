import { useEffect, useState, useSyncExternalStore } from 'react';
import { useGuestLanguageCode } from '../../guest/language/GuestLanguageContext';
import type { AudienceStatus } from '../../guest/useAudience';
import { useT } from '../../i18n/useT';
import type { PollActivity } from '../../polls/types';
import { QuizName } from './name/QuizName';
import { QuizNotice } from './name/QuizNotice';
import { QuizPlace } from './place/QuizPlace';
import { QuizQuestion } from './question/QuizQuestion';
import { QuizSession } from './quizSession';
import { quizStateOf } from './quizState';
import { QUIZ_CARD_TEST_IDS as IDS } from './testIds';
import { quizName, quizRefusal } from './texts';

export type QuizCardProps = {
  code: string;
  // A quiz's activity: `quiz` is there.
  activity: PollActivity;
  status: AudienceStatus;
  presenter: string;
  // Told whether this guest has an answer on the question on screen.
  onPicked?(picked: boolean): void;
};

// The quiz on a guest's phone: the session, the card's frame and the part for its row of C11's table. The card scrolls
// inside the space under the progress.
export function QuizCard({ code, activity, status, presenter, onPicked }: QuizCardProps) {
  const t = useT();
  const create = () => new QuizSession(code, activity, status);
  const [session, setSession] = useState(create);
  if (session.code !== code) setSession(create());

  // In this order, or the first read goes out without the language.
  const language = useGuestLanguageCode();
  useEffect(() => {
    session.readIn(language);
  }, [session, language]);
  useEffect(() => session.connect(), [session]);
  useEffect(() => session.follow(activity, status), [session, activity, status]);

  const view = useSyncExternalStore(session.subscribe, session.snapshot);
  const { guest, standing, tap, editing } = view;
  const { quiz } = view.activity;
  const { row, notice } = quizStateOf({ quiz, guest, tap, online: view.online });

  const picked = tap !== null && tap.send !== 'failed';
  useEffect(() => {
    onPicked?.(picked);
    return () => onPicked?.(false);
  }, [onPicked, picked]);

  // A notice that comes while a question is open waits until the guest has answered or the question closes: coming in over the
  // answers, it would push them down under a finger. One that was there when the answers came up stays.
  const open = quiz.phase === 'open' && !picked;
  const answersUp = open && !editing ? `${quiz.run}/${quiz.question}/${view.activity.round}` : null;
  const [upWithout, setUpWithout] = useState<string | null>(null);
  if (answersUp !== null && notice === null && upWithout !== answersUp) setUpWithout(answersUp);
  if (!open && upWithout !== null) setUpWithout(null);
  const held = notice !== null && answersUp !== null && upWithout === answersUp;

  const noticeFor = notice && !held && (
    <QuizNotice
      {...notice}
      presenter={presenter}
      name={guest!.name!}
      fromQuestion={guest!.fromQuestion}
      refusal={view.nameRefusal}
      taken={view.nameTaken}
      brief={quiz.phase === 'ready' || quiz.phase === 'open'}
      changeBelow={quiz.stage === 'board' || quiz.stage === 'winners'}
      onChange={session.changeName}
    />
  );

  const refused = view.readRefusal && (
    <p role="alert" data-testid={IDS.refused}>
      {quizRefusal(t, 'answer', view.readRefusal)}
    </p>
  );

  function part() {
    // The name box stays one and the same element through a new state, so it keeps its focus.
    if (editing || ((row === 'naming' || row === 'named') && !notice))
      return (
        <QuizName
          key="name"
          presenter={presenter}
          name={guest?.name ?? null}
          editing={editing}
          draft={view.nameDraft}
          online={view.online}
          onDraft={session.typeName}
          onSuggest={session.suggestName}
          onSave={session.saveName}
          onChange={session.changeName}
          onBack={session.keepName}
        />
      );
    if (notice?.whole) return noticeFor;
    switch (row) {
      case 'loading':
        return (
          refused || (
            <p data-testid={IDS.loading} className="text-[0.625rem] font-bold uppercase">
              {quizName(t)}
            </p>
          )
        );
      case 'naming':
      case 'named':
        return null;
      case 'board':
      case 'revealing':
      case 'final':
        return (
          <>
            {noticeFor}
            {/* A refused read would otherwise leave the wait for good. A place that was read stays. */}
            {row !== 'revealing' && standing === null && refused ? (
              refused
            ) : (
              <QuizPlace
                row={row}
                quiz={quiz}
                presenter={presenter}
                standing={standing}
                onChangeName={session.changeName}
              />
            )}
          </>
        );
      default:
        return (
          <>
            {noticeFor}
            <QuizQuestion
              key={`${quiz.run}/${quiz.question}`}
              row={row}
              activity={view.activity}
              presenter={presenter}
              tap={tap}
              refusal={view.tapRefusal}
              standing={standing}
              onChoose={session.choose}
              onChangeName={session.changeName}
            />
          </>
        );
    }
  }

  return (
    <div className="relative min-h-60 flex-1">
      <div data-testid={IDS.scroll} className="absolute inset-0 flex flex-col overflow-y-auto">
        <article
          data-testid={IDS.card}
          data-row={row}
          className="flex shrink-0 grow flex-col gap-[0.5625rem] rounded-[14px] bg-white p-[0.8125rem] text-[#0f172a] shadow-[0_10px_30px_rgb(0_0_0/.25)] [overflow-wrap:anywhere]"
        >
          {part()}
        </article>
      </div>
    </div>
  );
}
