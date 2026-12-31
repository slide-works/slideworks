import type { AudienceStatus } from '../../guest/useAudience';
import { useT } from '../../i18n/useT';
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

// TODO: a stub. The boxes to type in, what this phone sent and what the room has replace it.
export function QuickOpenCard({ activity }: QuickOpenCardProps) {
  const t = useT();
  const { preset } = activity.quick!;
  return (
    <section data-testid={preset === 'cloud' ? IDS.cloud : IDS.text}>
      <p data-testid={IDS.kind}>{quickKind(t, preset)}</p>
      <h2 data-testid={IDS.question}>{quickQuestion(t, activity.question)}</h2>
    </section>
  );
}
