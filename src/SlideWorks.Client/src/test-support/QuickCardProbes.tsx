import { useAudiencePolls } from '../guest/AudiencePollsContext';
import { PollAnswerLive } from '../polls/guest/PollAnswerLive';
import { PollCard } from '../polls/guest/PollCard';
import { usePollAnswer } from '../polls/guest/usePollAnswer';
import type { PollActivity } from '../polls/types';
import type { QuestionCardProps } from '../questions/guest/QuestionCard';
import { QuestionAnswerLive } from '../questions/guest/QuestionAnswerLive';

// Component tests only: each session with a renderCard that shows what it was given.

function GivenPollCard({ given }: { given: object }) {
  const answer = usePollAnswer();
  return (
    <>
      <pre data-testid="given">{JSON.stringify(given)}</pre>
      <button type="button" onClick={() => answer.toggle(1)}>
        Pick the second
      </button>
    </>
  );
}

export function PollRenderCardProbe({ activity }: { activity: PollActivity }) {
  return (
    <PollAnswerLive
      code="482913"
      activity={activity}
      status="live"
      polls={useAudiencePolls()!}
      renderCard={(card) => <GivenPollCard given={card} />}
    >
      <PollCard activity={activity} presenter="Sam" code="482913" />
    </PollAnswerLive>
  );
}

function GivenQuestionCard({ card }: { card: QuestionCardProps }) {
  return (
    <>
      <pre data-testid="given">{Object.keys(card).sort().join()}</pre>
      <pre data-testid="given-values">
        {JSON.stringify({ presenter: card.presenter, status: card.status, scroll: card.scroll })}
      </pre>
      <p data-testid="given-state">{card.view.state}</p>
      <button type="button" onClick={() => card.onChange([4])}>
        Fill in 4
      </button>
      <button type="button" onClick={card.onSend}>
        Send it
      </button>
    </>
  );
}

export function QuestionRenderCardProbe({ activity }: { activity: PollActivity }) {
  return (
    <QuestionAnswerLive
      code="482913"
      slide={8}
      activity={activity}
      status="live"
      polls={useAudiencePolls()!}
      presenter="Sam"
      scroll="page"
      renderCard={(card) => <GivenQuestionCard card={card} />}
    />
  );
}
