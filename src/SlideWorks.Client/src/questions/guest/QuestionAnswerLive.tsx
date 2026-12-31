import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useGuestLanguageCode } from '../../guest/language/GuestLanguageContext';
import type { AudiencePolls, AudienceStatus } from '../../guest/useAudience';
import type { PollActivity } from '../../polls/types';
import { questionInput } from './inputs';
import { QuestionAnswerSession, type QuestionInputRules } from './questionAnswerSession';
import { QuestionCard, type QuestionCardProps } from './QuestionCard';

export type QuestionAnswerLiveProps = {
  code: string;
  // The slide the activity is on, which tells two draft questions apart.
  slide: number;
  // A question's activity: `ask` is there.
  activity: PollActivity;
  status: AudienceStatus;
  polls: AudiencePolls;
  presenter: string;
  // What scrolls the card.
  scroll?: 'own' | 'page';
  // Draws instead of QuestionCard, from the same props.
  renderCard?(card: QuestionCardProps): ReactNode;
};

function rulesOf(activity: PollActivity): QuestionInputRules {
  const ask = activity.ask!;
  const input = questionInput(ask);
  return {
    start: () => input.start(ask, activity.options),
    ready: (draft) => input.ready(ask, activity.options, draft),
  };
}

// The guest's answer to the question on screen: the session over the real routes and connection, and its card.
export function QuestionAnswerLive({
  code,
  slide,
  activity,
  status,
  polls,
  presenter,
  scroll,
  renderCard,
}: QuestionAnswerLiveProps) {
  const rules = useMemo(() => rulesOf(activity), [activity]);
  const create = () => new QuestionAnswerSession(code, polls, slide, activity, status, rules);
  const [session, setSession] = useState(create);
  if (session.code !== code || session.polls !== polls) setSession(create());

  // In this order, or the first read goes out without the language.
  const language = useGuestLanguageCode();
  useEffect(() => {
    session.readIn(language);
  }, [session, language]);
  useEffect(() => session.connect(), [session]);
  useEffect(
    () => session.follow(slide, activity, status, rules),
    [session, slide, activity, status, rules],
  );

  const view = useSyncExternalStore(session.subscribe, session.snapshot);
  const card: QuestionCardProps = {
    view,
    status,
    presenter,
    onChange: session.change,
    onSend: session.send,
    onClear: session.clear,
    onEdit: session.edit,
    scroll,
  };
  return renderCard ? renderCard(card) : <QuestionCard {...card} />;
}
