import { useLayoutEffect, useRef } from 'react';
import type { AudienceStatus } from '../../guest/useAudience';
import { useT } from '../../i18n/useT';
import { OpenAnswerCard } from '../../openResponses/guest/OpenAnswerCard';
import { WordCard } from '../../openResponses/guest/WordCard';
import type { PollActivity } from '../../polls/types';
import { QUICK_CARD_TEST_IDS as IDS } from './testIds';
import { quickKind, quickQuestion } from './texts';

export type QuickOpenCardProps = {
  code: string;
  // A quick word cloud's or short text's activity: `quick.preset` is 'cloud' or 'text'.
  activity: PollActivity;
  // The slide the activity is on, which the open response routes (/words, /text) take.
  slide: number;
  status: AudienceStatus;
  presenter: string;
  // What scrolls the card: itself, or the page.
  scroll?: 'own' | 'page';
  // Told whether this phone has an answer in the round.
  onPicked?(picked: boolean): void;
};

// A quick word cloud or short text on a guest's phone (C11): the card its slide has, asking the quick poll's question.
export function QuickOpenCard({
  code,
  activity,
  slide,
  status,
  presenter,
  scroll = 'own',
  onPicked,
}: QuickOpenCardProps) {
  const t = useT();
  const { preset } = activity.quick!;
  const page = scroll === 'page';
  const Card = preset === 'cloud' ? WordCard : OpenAnswerCard;

  // A new round is a new card (QuickCard keys it), which starts at its top.
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (page && box.current!.getBoundingClientRect().top < 0) box.current!.scrollIntoView();
  }, [page]);

  return (
    <div
      ref={box}
      data-testid={preset === 'cloud' ? IDS.cloud : IDS.text}
      className={page ? 'flex flex-1 scroll-mt-16 flex-col' : 'relative min-h-60 flex-1'}
    >
      {/* What is focused scrolls clear of the pinned reactions. */}
      <div
        className={`flex flex-col [overflow-wrap:anywhere] [&_button]:scroll-mb-36 [&_input]:min-h-11 [&_input]:scroll-mb-36 [&_textarea]:scroll-mb-36 ${page ? '' : 'absolute inset-0 overflow-y-auto'}`}
      >
        <Card
          code={code}
          slide={slide}
          status={status}
          presenter={presenter}
          asked={{ kind: quickKind(t, preset), question: quickQuestion(t, activity.question) }}
          round={activity.round!}
          onStored={onPicked}
        />
      </div>
    </div>
  );
}
