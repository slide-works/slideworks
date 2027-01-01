import { useContext } from 'react';
import { CountdownCard } from '../countdown/guest/CountdownCard';
import type { Countdown } from '../countdown/types';
import { useT } from '../i18n/useT';
import { OpenQuestionsContext } from '../qa/guest/OpenQuestionsContext';
import { PollAnswerLive, type PollBarsSeen } from '../polls/guest/PollAnswerLive';
import { PollCard } from '../polls/guest/PollCard';
import { QuestionAnswerLive } from '../questions/guest/QuestionAnswerLive';
import { QuickCard } from '../quickPolls/guest/QuickCard';
import { isOpenPreset } from '../quickPolls/presets';
import { QuizCard } from '../quiz/guest/QuizCard';
import { quizName } from '../quiz/guest/texts';
import { WheelCard } from '../wheel/guest/WheelCard';
import type { Wheel } from '../wheel/types';
import type { PollActivity } from '../polls/types';
import { useAudiencePolls } from './AudiencePollsContext';
import { GUEST_TEST_IDS } from './testIds';
import type { AudienceStatus } from './useAudience';

const DOT_DELAYS = ['', '[animation-delay:200ms]', '[animation-delay:400ms]'];

export type ActivitySlotProps = {
  // The join code the page is on, for the poll's GET and PUT.
  code: string;
  // The audience state's activity: the poll on screen, or null for a slide with nothing to answer.
  activity: PollActivity | null;
  // The audience connection's status, so an unsent pick waits while it is reconnecting or offline.
  status: AudienceStatus;
  // The presenter's name, as the card's copy names them ("Private: Sam sees totals only").
  presenter: string;
  // The slide the activity is on, which a question's card needs; a poll's doesn't.
  slide?: number;
  // The Q&A slide is on screen, where the card points at the Questions tab.
  qaSlide?: boolean;
  // The slide on screen's own countdown, when it has nothing to answer: its card stands in for the waiting card.
  countdown?: Countdown;
  // The wheel of the slide on screen, with the slide's headline: its card stands in for the waiting card.
  wheel?: { wheel: Wheel; headline?: string };
  // The counts a poll's card shows, for the slide above it.
  onPollBars?(bars: PollBarsSeen | null): void;
  // Whether the guest has anything picked on a poll's card.
  onPollPicked?(picked: boolean): void;
  // What scrolls a question's card: its own box, or the page.
  questionScroll?: 'own' | 'page';
};

// The card below the mirrored slide: it fills the space under the progress. A poll on screen takes it over with its
// card (SW-6 V6), a question's when the activity has an `ask`, the quiz's when it has a `quiz`, or the quick poll's
// when it has `quick`; a poll's and a question's get the audience connection's poll channel from GuestLive. Any other slide shows the countdown's card while
// its own countdown goes, a wheel slide the wheel's, else SW-5's waiting card.
export function ActivitySlot({
  code,
  activity,
  status,
  presenter,
  slide,
  qaSlide,
  countdown,
  wheel,
  onPollBars,
  onPollPicked,
  questionScroll = 'own',
}: ActivitySlotProps) {
  const t = useT();
  const openQuestions = useContext(OpenQuestionsContext);
  const polls = useAudiencePolls();
  // A quiz's activity is a poll's on the wire, with its `quiz` part (C10).
  if (activity?.quiz)
    return (
      <section
        data-testid={GUEST_TEST_IDS.activity}
        aria-label={quizName(t)}
        className="flex min-h-0 flex-1 flex-col"
      >
        <QuizCard
          code={code}
          activity={activity}
          status={status}
          presenter={presenter}
          onPicked={onPollPicked}
        />
      </section>
    );
  if (activity?.type === 'poll') {
    if (polls === null)
      throw new Error('A poll card needs the audience connection: render it inside GuestLive.');
    if (activity.quick)
      return (
        <section
          data-testid={GUEST_TEST_IDS.activity}
          aria-label={t('Poll')}
          // A Rating, Number, word cloud or short text is laid out as a question, a choice as a poll.
          className={`flex flex-1 flex-col ${
            (activity.ask || isOpenPreset(activity.quick.preset)) && questionScroll === 'page'
              ? ''
              : 'min-h-0'
          }`}
        >
          <QuickCard
            code={code}
            activity={activity}
            status={status}
            polls={polls}
            presenter={presenter}
            slide={slide}
            scroll={questionScroll}
            onPicked={onPollPicked}
          />
        </section>
      );
    if (activity.ask) {
      if (slide === undefined) throw new Error('A question card needs the slide it is on.');
      return (
        <section
          data-testid={GUEST_TEST_IDS.activity}
          aria-label={t('Activity')}
          // Scrolled by the page, the slot is as tall as the card: nothing holds it to the screen.
          className={`flex flex-1 flex-col ${questionScroll === 'page' ? '' : 'min-h-0'}`}
        >
          <QuestionAnswerLive
            code={code}
            slide={slide}
            activity={activity}
            status={status}
            polls={polls}
            presenter={presenter}
            scroll={questionScroll}
          />
        </section>
      );
    }
    return (
      <section
        data-testid={GUEST_TEST_IDS.activity}
        aria-label={t('Poll')}
        className="flex min-h-0 flex-1 flex-col"
      >
        <PollAnswerLive
          code={code}
          activity={activity}
          status={status}
          polls={polls}
          onBars={onPollBars}
          onPicked={onPollPicked}
        >
          <PollCard activity={activity} presenter={presenter} code={code} />
        </PollAnswerLive>
      </section>
    );
  }
  if (qaSlide && openQuestions !== null)
    return (
      <section
        data-testid={GUEST_TEST_IDS.activity}
        aria-label={t('Activity')}
        className="flex min-h-24 flex-1 flex-col items-center justify-center gap-3 rounded-[14px] border border-white/15 bg-white/5 px-4 py-4 text-center"
      >
        <p className="font-head text-[15px] font-bold">{t('Ask or upvote a question')}</p>
        <button
          type="button"
          onClick={openQuestions}
          className="min-h-11 cursor-pointer rounded-xl bg-(--sw-accent) px-5 text-[15px] font-bold text-(--sw-on-accent) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-glow)"
        >
          {t('Go to questions')}
        </button>
      </section>
    );
  if (countdown) return <CountdownCard countdown={countdown} presenter={presenter} />;
  if (wheel) return <WheelCard {...wheel} presenter={presenter} />;
  return (
    <section
      data-testid={GUEST_TEST_IDS.activity}
      aria-label={t('Activity')}
      className="flex min-h-24 flex-1 flex-col items-center justify-center gap-2.5 rounded-[14px] border border-dashed border-white/15 px-4 py-4 text-center"
    >
      <div aria-hidden className="flex gap-1.5">
        {DOT_DELAYS.map((delay) => (
          <i
            key={delay}
            className={`size-[7px] animate-pulse rounded-full bg-(--sw-accent-glow) motion-reduce:animate-none ${delay}`}
          />
        ))}
      </div>
      <p data-testid={GUEST_TEST_IDS.activityWaiting} className="font-head text-[15px] font-bold">
        {t('Nothing to answer yet')}
      </p>
      <p className="text-[13px] leading-snug text-(--sw-night-2)">
        {t('Polls and questions appear here when the presenter gets to them. Keep this page open.')}
      </p>
    </section>
  );
}
