import { useId, useState, type ReactNode } from 'react';
import type { Comparison } from './compare/useCompare';
import { KindBody } from './kinds';
import { RoundSwitch } from './RoundSwitch';
import { RESULTS_TEST_IDS as IDS } from './testIds';
import type { TalkQuestion } from './types';
import { cardSubline, cardTitle } from './words';

// One question of a talk (SW-12 K9): the newest round, or the one picked by hand, drawn by its kind. While comparing it
// is always the newest, and it stays there when comparing stops.
export function QuestionCard({
  question,
  joined,
  deckId,
  readAt,
  comparing,
  compared,
  picture,
}: {
  question: TalkQuestion;
  joined: number;
  deckId: string;
  readAt: number;
  comparing: boolean;
  compared: ReturnType<Comparison['of']>;
  // Nothing on a phone, for a deleted slide and when the deck couldn't be read: the card then has no gap for it.
  picture?: ReactNode;
}) {
  const titleId = useId();
  const [picked, setPicked] = useState<string | null>(null);
  if (comparing && picked !== null) setPicked(null);
  const round =
    question.rounds.find((each) => each.id === picked) ??
    question.rounds[question.rounds.length - 1];
  // Opened, and not one answer came in: a hidden one is an answer.
  const nobody = round.answered === 0 && !('hidden' in round.answers && round.answers.hidden > 0);

  return (
    <article data-testid={IDS.card} aria-labelledby={titleId} className="panel flex gap-5 p-4">
      {picture && <div className="w-40 shrink-0">{picture}</div>}
      <div className="grid min-w-0 flex-1 grid-cols-1 content-start gap-3">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="grid min-w-0 flex-1 basis-60 grid-cols-1 justify-items-start gap-1">
            <h3
              id={titleId}
              data-testid={IDS.cardTitle}
              dir="auto"
              className="max-w-full text-base font-semibold wrap-anywhere text-ink"
            >
              {cardTitle(round.question, question.slide)}
            </h3>
            <p data-testid={IDS.cardSubline} className="text-meta text-ink-muted">
              {cardSubline(question, round, joined)}
            </p>
            {question.deleted && (
              <span data-testid={IDS.deleted} className="pill pill-warn whitespace-normal">
                Slide deleted since
              </span>
            )}
            {question.edited && (
              <span data-testid={IDS.edited} className="pill pill-warn whitespace-normal">
                Slide edited since
              </span>
            )}
            {compared.note && (
              <span data-testid={IDS.compareNote} className="pill pill-neutral whitespace-normal">
                {compared.note}
              </span>
            )}
          </div>
          {question.rounds.length > 1 && !comparing && (
            <RoundSwitch
              rounds={question.rounds}
              shown={round.id}
              labelledBy={titleId}
              onPick={setPicked}
            />
          )}
        </div>
        {nobody && (
          <p data-testid={IDS.nobody} className="text-meta text-ink-muted">
            Opened, but nobody answered.
          </p>
        )}
        {/* With nothing here, the kind still draws the other talk's bars. */}
        {(!nobody || compared.other) && (
          <KindBody
            key={round.id}
            answers={round.answers}
            round={round}
            deckId={deckId}
            readAt={readAt}
            other={compared.other}
          />
        )}
      </div>
    </article>
  );
}
