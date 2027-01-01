import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useT } from '../../i18n/useT';
import { notOpenYet, notSent } from '../../questions/guest/texts';
import { CardClock } from '../../time/guest/CardClock';
import { LateNote } from '../../time/guest/LateNote';
import { GUEST_CLOCK_TEST_IDS } from '../../time/testIds';
import { offlineWithLimit } from '../../time/texts';
import type { AudienceStatus } from '../../guest/useAudience';
import { openResponseErrorSentence } from '../errors';
import { OPEN_RESPONSE_TEST_IDS as IDS } from '../testIds';
import { holdsText, useOpenResponse } from '../useOpenResponse';
import { CARD, FIELD, HINT, KIND, SEND } from './cardLook';
import { ClosedLines } from './ClosedLines';
import { PrivacyLine } from './PrivacyLine';
import { SendRow } from './SendRow';
import { useClosedFocus } from './useClosedFocus';
import { useStored } from './useStored';
import type { AskedAs } from './askedAs';

const MAX_TEXT_LENGTH = 200;

// The phone's card on an open-text slide (SW-8 D3): the question, one answer to send, the guest's stored answer and, when
// the audience event carries them, the room's answers. After a send, focus goes back to the text box.
export function OpenAnswerCard({
  code,
  slide,
  status,
  presenter,
  onOpen,
  asked,
  round,
  onStored,
}: {
  code: string;
  slide: number;
  status: AudienceStatus;
  // Named on the privacy line.
  presenter?: string;
  // Told whether the round is open, and false once the card leaves the screen.
  onOpen?(open: boolean): void;
  // The label and question of a card that isn't on a slide of this kind (a quick poll), in place of the view's.
  asked?: AskedAs;
  // The one round this card takes reads and events of. A slide's own card takes every round of its slide.
  round?: string;
  // Told whether this phone has an entry stored in the round, and false once the card leaves the screen.
  onStored?(stored: boolean): void;
}) {
  const t = useT();
  const response = useOpenResponse(code, slide, status, round);
  const [draft, setDraft] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const view = response.view?.kind === 'open-text' ? response.view : null;
  const room = response.room?.type === 'openText' ? response.room : null;
  const closed = view?.phase === 'closed';
  // What was typed for a round that closed and isn't stored, once nothing is on its way.
  const left =
    closed && !response.sending && draft.trim() !== '' && !holdsText(view.mineText, draft);
  // The text in the box when a Send failed, until it is changed.
  const [refused, setRefused] = useState<string | null>(null);
  // Time running out, or a failed Send, is said as such. A late answer has its own line.
  const failed = left && !response.late && (response.timedOut || refused === draft);
  const offline = !!view?.clock && status !== 'live';
  // The round the last send got through for, until the guest types again.
  const [sentFor, setSentFor] = useState<string | null>(null);
  // What is typed now, for a Send whose reply comes after more was typed.
  const newest = useRef(draft);
  const focus = useClosedFocus(closed);

  const open = view?.phase === 'open';
  // The newest callback, so a caller that passes a new one on each render is told nothing twice.
  const tell = useRef(onOpen);
  useEffect(() => {
    tell.current = onOpen;
  });
  useEffect(() => {
    tell.current?.(open);
  }, [open]);
  useEffect(() => () => tell.current?.(false), []);
  useStored(!!view && view.mineText !== '', onStored);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const round = view && view.phase !== 'draft' ? view.round : null;
    setSentFor(null);
    const sent = await response.sendText(draft);
    if (!sent) setRefused(newest.current);
    // Typed on while it was on its way: the newer text stays, unsent, with the cursor where it is.
    if (newest.current !== draft) return;
    if (sent) {
      newest.current = '';
      setDraft('');
      setSentFor(round);
    }
    box.current?.focus();
  };

  const kind = <p className={KIND}>{asked?.kind ?? t('Open question')}</p>;
  const question = asked?.question ?? view?.question ?? '';
  // A card that is told its question shows it before the view is there, and when the read failed.
  const shown = view !== null || asked !== undefined;
  // The button goes once the read lands, so focus moves to the question first.
  const readAgain = () => {
    focus.heading.ref.current?.focus();
    response.reread();
  };

  return (
    <section data-testid={IDS.answerCard} className={shown ? CARD : 'flex flex-col gap-3 text-sm'}>
      {shown && (
        <form {...focus.form} onSubmit={submit} className="flex flex-col gap-2">
          {view?.clock ? (
            // As on the poll's card: the seconds stand at the end of the label's row, and the bar takes the line below.
            <div className="flex flex-wrap items-center gap-2">
              {kind}
              <CardClock key={view.round} clock={view.clock} />
            </div>
          ) : (
            kind
          )}
          <h2
            {...focus.heading}
            data-testid={IDS.question}
            className="font-head text-base font-bold"
            // The presenter typed it mid-talk, in any language.
            dir={asked && 'auto'}
          >
            {question}
          </h2>
          {view === null ? null : closed ? (
            <ClosedLines
              line={focus.line}
              typed={left ? draft : null}
              unsent={left && !failed && !response.late && view.mineText === ''}
            />
          ) : (
            <>
              {view.phase === 'draft' && presenter !== undefined && (
                <p>{notOpenYet(t, presenter)}</p>
              )}
              <textarea
                ref={box}
                data-testid={IDS.input}
                aria-label={t('{question} (your answer)', { question })}
                placeholder={t('Type your answer')}
                maxLength={MAX_TEXT_LENGTH}
                value={draft}
                disabled={view.phase !== 'open'}
                onChange={(change) => {
                  newest.current = change.target.value;
                  setSentFor(null);
                  setDraft(change.target.value);
                }}
                className={`min-h-20 ${FIELD}`}
              />
              <p className={HINT}>{t('Up to {max} characters.', { max: MAX_TEXT_LENGTH })}</p>
              <SendRow
                disabled={view.phase !== 'open' || response.sending || draft.trim() === ''}
                sent={view.phase === 'open' && sentFor === view.round}
              />
            </>
          )}
        </form>
      )}
      {/* Right under Send, above what is stored already, so a long answer doesn't push them off the screen. */}
      {offline && <p data-testid={GUEST_CLOCK_TEST_IDS.offline}>{offlineWithLimit(t)}</p>}
      {response.late && (
        <div role="alert">
          <LateNote />
        </div>
      )}
      {(closed ? failed : response.error !== null) && (
        <p
          data-testid={IDS.error}
          role="alert"
          className={shown ? 'text-[#b91c1c]' : 'text-[#fca5a5]'}
        >
          {closed ? notSent(t) : openResponseErrorSentence(response.error!.code, t)}
        </p>
      )}
      {asked && !view && response.error !== null && (
        <button type="button" onClick={readAgain} className={SEND}>
          {t('Try again')}
        </button>
      )}
      {view && view.mineText !== '' && (
        <p
          data-testid={IDS.mine}
          className="rounded-lg bg-[#eef2ff] px-3 py-2 [overflow-wrap:anywhere]"
        >
          {view.mineText}
        </p>
      )}
      {room && room.answers.length > 0 && (
        <ul
          data-testid={IDS.room}
          aria-label={t("The room's answers")}
          className="flex flex-col gap-1.5"
        >
          {room.answers.map((answer) => (
            <li key={answer.number} data-testid={IDS.roomEntry}>
              {answer.text}
            </li>
          ))}
        </ul>
      )}
      {view && presenter !== undefined && <PrivacyLine presenter={presenter} />}
    </section>
  );
}
