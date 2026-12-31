import type { AudiencePolls, AudienceStatus } from '../../guest/useAudience';
import { PollAnswerLive } from '../../polls/guest/PollAnswerLive';
import { PollCard } from '../../polls/guest/PollCard';
import type { PollActivity } from '../../polls/types';
import { QuestionAnswerLive } from '../../questions/guest/QuestionAnswerLive';
import type { QuestionCardProps } from '../../questions/guest/QuestionCard';
import { QuickChoiceBody } from './QuickChoiceBody';
import { QuickNumberBody } from './QuickNumberBody';
import { QuickRatingBody } from './QuickRatingBody';

export type QuickCardProps = {
  code: string;
  // A quick poll's activity: `quick` is there.
  activity: PollActivity;
  status: AudienceStatus;
  polls: AudiencePolls;
  presenter: string;
  // The slide the activity is on, which Rating and Number need, as any question does.
  slide?: number;
  // What scrolls a Rating's or Number's card.
  scroll?: 'own' | 'page';
  onPicked?(picked: boolean): void;
};

// The quick poll on a guest's phone (C8): the preset picks the body, and the poll's or question's own session sends
// the answer.
export function QuickCard({
  code,
  activity,
  status,
  polls,
  presenter,
  slide,
  scroll,
  onPicked,
}: QuickCardProps) {
  const { preset } = activity.quick!;
  if (preset === 'rating' || preset === 'number') {
    if (slide === undefined) throw new Error('A question card needs the slide it is on.');
    const body = (card: QuestionCardProps) =>
      preset === 'rating' ? <QuickRatingBody {...card} /> : <QuickNumberBody {...card} />;
    return (
      <QuestionAnswerLive
        code={code}
        slide={slide}
        activity={activity}
        status={status}
        polls={polls}
        presenter={presenter}
        scroll={scroll}
        renderCard={body}
      />
    );
  }
  return (
    <PollAnswerLive
      code={code}
      activity={activity}
      status={status}
      polls={polls}
      onPicked={onPicked}
      renderCard={(card) => <QuickChoiceBody {...card} />}
    >
      <PollCard activity={activity} presenter={presenter} code={code} />
    </PollAnswerLive>
  );
}
