import { useRef } from 'react';
import { useT } from '../../../i18n/useT';
import { useFocusHandOn } from '../question/useFocusHandOn';
import { useSaidOnce } from '../question/useSaidOnce';
import type { QuizNoticeState } from '../quizState';
import {
  changeMyName,
  joinedDuring,
  keptNote,
  pickAnotherName,
  playingAs,
  pointsStay,
  quizName,
  quizRefusal,
  renamedLead,
  renamedNotice,
} from '../texts';
import { GHOST, HEADING, HINT, INLINE_LINK, KICKER, REFUSAL } from './looks';
import { QUIZ_NAME_TEST_IDS as IDS } from './testIds';
import { withName } from './withName';

export type QuizNoticeProps = QuizNoticeState & {
  presenter: string;
  name: string;
  // The question they joined during, or null.
  fromQuestion: number | null;
  // Why the name they had typed was not taken when the quiz started (the server's code), or null.
  refusal: string | null;
  // With name_taken: the name they typed and a free one.
  taken: { name: string; suggestion: string } | null;
  // A question is ready or open: the line is the name alone, without when they joined or why, so the answers stay in
  // view. The whole card and the line after the close have both.
  brief: boolean;
  // The card under a notice offers "Change my name" itself: a board and the winners do.
  changeBelow: boolean;
  onChange(): void;
};

// What a guest is told about a name they didn't choose: the whole card, or one line above what the card shows.
export function QuizNotice({
  kind,
  whole,
  presenter,
  name,
  fromQuestion,
  refusal,
  taken,
  brief,
  changeBelow,
  onChange,
}: QuizNoticeProps) {
  const t = useT();
  const button = useRef<HTMLButtonElement>(null);
  useFocusHandOn(button);
  const renamed = kind === 'renamed';
  const short = !whole && brief;
  const joined =
    !renamed && !short && fromQuestion !== null && fromQuestion > 1
      ? joinedDuring(t, fromQuestion)
      : null;
  const why =
    !renamed && !short && refusal !== null ? quizRefusal(t, 'name', refusal, taken) : null;
  const sentence = renamed ? renamedNotice(t, presenter, name) : playingAs(t, name);
  const said = useSaidOnce({
    key: `quiz-notice/${kind}/${name}${short ? '/short' : ''}`,
    words: [sentence, joined, why].filter(Boolean).join(' '),
  });

  const theName = (
    <span dir="auto" data-testid={IDS.noticeName}>
      {name}
    </span>
  );
  const action = (
    <button
      ref={button}
      type="button"
      data-testid={IDS.noticeChange}
      onClick={onChange}
      className={whole ? `${GHOST} ${renamed ? 'mt-auto' : ''}` : INLINE_LINK}
    >
      {renamed ? pickAnotherName(t) : changeMyName(t)}
    </button>
  );
  const refused = why && <p className={REFUSAL}>{why}</p>;
  const announce = (
    <p aria-live="polite" data-testid={IDS.noticeAnnounce} className="sr-only">
      {said}
    </p>
  );

  if (!whole)
    return (
      // As few lines as the words need, so the answers below keep their room.
      <div
        data-testid={IDS.noticeLine}
        data-notice={kind}
        className="rounded-lg bg-(--sw-paper) px-2.5 py-1.5 text-xs leading-snug"
      >
        <span data-testid={IDS.noticeText} className="font-semibold">
          {renamed
            ? withName((mark) => renamedNotice(t, presenter, mark), theName)
            : withName((mark) => playingAs(t, mark), theName)}
        </span>{' '}
        {joined && (
          <span data-testid={IDS.noticeJoined} className="block">
            {joined}
          </span>
        )}
        {refused}
        {!changeBelow && action}
        {announce}
      </div>
    );

  return (
    <div
      data-testid={IDS.notice}
      data-notice={kind}
      className="flex flex-1 flex-col gap-[0.5625rem]"
    >
      <p className={KICKER}>{quizName(t)}</p>
      {renamed ? (
        <div
          data-testid={IDS.noticeText}
          className="flex flex-1 flex-col items-center justify-center gap-1.5 py-2 text-center text-[0.84375rem] text-(--sw-muted)"
        >
          <p>{renamedLead(t, presenter)}</p>
          <p className="font-head max-w-full text-[1.625rem] leading-tight font-extrabold text-(--sw-accent-dark)">
            {theName}
          </p>
          <p>{pointsStay(t)}</p>
        </div>
      ) : (
        <>
          <h2 data-testid={IDS.noticeText} className={HEADING}>
            {withName((mark) => playingAs(t, mark), theName)}
          </h2>
          {joined && (
            <p data-testid={IDS.noticeJoined} className={HINT}>
              {joined}
            </p>
          )}
          {/* A guest named for them never saw the name box, which says who sees their answers. */}
          <p className={HINT}>{keptNote(t, presenter)}</p>
          {refused}
        </>
      )}
      {action}
      {announce}
    </div>
  );
}
