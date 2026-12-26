import { useId } from 'react';
import type { AudienceStatus } from '../../guest/useAudience';
import { useT } from '../../i18n/useT';
import { CardClock } from '../../time/guest/CardClock';
import { questionInput, questionWords } from './inputs';
import type { QuestionAnswerView, QuestionDraft } from './questionAnswerSession';
import { QuestionFoot } from './QuestionFoot';
import { QUESTION_CARD_TEST_IDS as IDS } from './testIds';
import { privacyNote, roundNumber } from './texts';

const sameValues = (a: QuestionDraft, b: readonly number[]) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

export type QuestionCardProps = {
  view: QuestionAnswerView;
  status: AudienceStatus;
  presenter: string;
  onChange(draft: QuestionDraft): void;
  onSend(): void;
  onClear(): void;
  onEdit(): void;
};

// A question on a guest's phone: its kind, round and words, the type's input and the foot. The whole card scrolls, with
// the privacy line, in the space under the slide. Everything about the question is drawn from view.activity, so it always
// fits the draft. A new question or round (view.question) is a new card, at the top.
export function QuestionCard({
  view,
  status,
  presenter,
  onChange,
  onSend,
  onClear,
  onEdit,
}: QuestionCardProps) {
  const t = useT();
  const questionId = useId();
  const { activity, mine, state, tally } = view;
  const ask = activity.ask!;
  const texts = activity.options;
  const { Body, progress } = questionInput(ask);
  const sent = mine !== null && sameValues(view.draft, mine.values);
  // The room's numbers show beside an answer that counts, never while one is being filled in.
  const counted = sent && (state === 'sent' || state === 'loading' || activity.phase === 'closed');

  return (
    // The box takes what is left under the slide whatever the card holds, so the card scrolls and the page doesn't. With
    // less than 15rem left (large text, or a phone about 800 px high or less) it keeps that height and the page scrolls
    // too, so a swipe past the card's end must reach the page.
    <div key={view.question} className="relative min-h-60 flex-1">
      <div
        data-testid={IDS.scroll}
        className="absolute inset-0 flex flex-col gap-2 overflow-y-auto"
      >
        {/* No overflow of its own: an input may stick to the top of what scrolls. */}
        <article
          data-testid={IDS.card}
          aria-labelledby={questionId}
          className="flex shrink-0 grow flex-col gap-[0.5625rem] rounded-[14px] bg-white p-[0.8125rem] text-[#0f172a] shadow-[0_10px_30px_rgb(0_0_0/.25)] [overflow-wrap:anywhere]"
        >
          <header className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[0.625rem] font-bold tracking-[.08em] uppercase">
              <p
                data-testid={IDS.kind}
                className="rounded-[4px] bg-[#eef2ff] px-1.5 py-0.5 text-[#3730a3]"
              >
                {questionWords(ask).kicker(t, ask)}
              </p>
              {activity.number > 1 && (
                <p data-testid={IDS.round} className="text-[#475569] normal-case">
                  {roundNumber(t, activity.number)}
                </p>
              )}
              {activity.clock && <CardClock key={activity.round} clock={activity.clock} />}
            </div>
            {/* Focusable by script only: the sideways hint leaves the focus here when a question hides it. */}
            <h2
              id={questionId}
              tabIndex={-1}
              data-question-heading
              data-testid={IDS.question}
              dir="auto"
              className="font-head text-start text-[1.0625rem] leading-snug font-bold"
            >
              {activity.question}
            </h2>
          </header>
          {/* Enter in a text field is Send, which does nothing while the draft isn't ready. */}
          <div
            className="grow"
            onKeyDown={({ key, target, nativeEvent }) => {
              const field = target instanceof HTMLInputElement && target.type === 'text';
              // keyCode 229 is an input method's own Enter in Safari, which ends the composition first.
              const composing = nativeEvent.isComposing || nativeEvent.keyCode === 229;
              if (field && key === 'Enter' && !composing) onSend();
            }}
          >
            <Body
              ask={ask}
              texts={texts}
              draft={view.draft}
              onChange={onChange}
              locked={view.locked}
              sent={sent && view.locked}
              room={counted ? (tally?.room ?? null) : null}
              answer={activity.answer ?? null}
              guess={view.guess}
            />
          </div>
          <QuestionFoot
            view={view}
            status={status}
            presenter={presenter}
            progress={progress(t, ask, texts, view.draft)}
            onSend={onSend}
            onClear={onClear}
            onEdit={onEdit}
          />
        </article>
        <p
          data-testid={IDS.privacy}
          className="shrink-0 px-1 text-[0.6875rem] text-(--sw-night-muted)"
        >
          {privacyNote(t, presenter)}
        </p>
      </div>
    </div>
  );
}
