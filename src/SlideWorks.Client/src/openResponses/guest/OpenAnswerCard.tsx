import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useT } from '../../i18n/useT';
import { notSent } from '../../questions/guest/texts';
import { CardClock } from '../../time/guest/CardClock';
import { LateNote } from '../../time/guest/LateNote';
import { GUEST_CLOCK_TEST_IDS } from '../../time/testIds';
import { offlineWithLimit } from '../../time/texts';
import type { AudienceStatus } from '../../guest/useAudience';
import { openResponseErrorSentence } from '../errors';
import { OPEN_RESPONSE_TEST_IDS as IDS } from '../testIds';
import { holdsText, useOpenResponse } from '../useOpenResponse';
import { CARD, FIELD, HINT, KIND, SEND } from './cardLook';
import { PrivacyLine } from './PrivacyLine';
import { useSendFocus } from './useSendFocus';

const MAX_TEXT_LENGTH = 200;

// The phone's card on an open-text slide (SW-8 D3): the question, one answer to send, the guest's stored answer and, when
// the audience event carries them, the room's answers. After a send, focus goes back to the text box.
export function OpenAnswerCard({
  code,
  slide,
  status,
  presenter,
  onOpen,
}: {
  code: string;
  slide: number;
  status: AudienceStatus;
  // Named on the privacy line.
  presenter?: string;
  // Told whether the round is open, and false once the card leaves the screen.
  onOpen?(open: boolean): void;
}) {
  const t = useT();
  const response = useOpenResponse(code, slide, status);
  const [draft, setDraft] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const view = response.view?.kind === 'open-text' ? response.view : null;
  const room = response.room?.type === 'openText' ? response.room : null;
  // What was typed and not sent before the time ran out, once nothing is on its way. A late answer has its own line.
  const unsent =
    response.timedOut &&
    !response.sending &&
    !response.late &&
    draft.trim() !== '' &&
    !holdsText(view!.mineText, draft);
  const offline = !!view?.clock && status !== 'live';
  const send = useSendFocus(response.timedOut, box);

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

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await response.sendText(draft)) setDraft('');
    box.current?.focus();
  };

  const kind = <p className={KIND}>{t('Open question')}</p>;

  return (
    <section data-testid={IDS.answerCard} className={view ? CARD : 'flex flex-col gap-3 text-sm'}>
      {view && (
        <form onSubmit={submit} className="flex flex-col gap-2">
          {view.clock ? (
            // As on the poll's card: the seconds stand at the end of the label's row, and the bar takes the line below.
            <div className="flex flex-wrap items-center gap-2">
              {kind}
              <CardClock key={view.round} clock={view.clock} />
            </div>
          ) : (
            kind
          )}
          <h2 data-testid={IDS.question} className="font-head text-base font-bold">
            {view.question}
          </h2>
          <textarea
            ref={box}
            data-testid={IDS.input}
            aria-label={t('{question} (your answer)', { question: view.question })}
            placeholder={t('Type your answer')}
            maxLength={MAX_TEXT_LENGTH}
            value={draft}
            onChange={(change) => setDraft(change.target.value)}
            className={`min-h-20 ${FIELD}`}
          />
          <p className={HINT}>{t('Up to {max} characters.', { max: MAX_TEXT_LENGTH })}</p>
          <button
            {...send}
            type="submit"
            data-testid={IDS.submit}
            disabled={view.phase !== 'open' || response.sending || draft.trim() === ''}
            className={SEND}
          >
            {t('Send')}
          </button>
        </form>
      )}
      {offline && <p data-testid={GUEST_CLOCK_TEST_IDS.offline}>{offlineWithLimit(t)}</p>}
      {response.late && (
        <div role="alert">
          <LateNote />
        </div>
      )}
      {(response.error !== null || unsent) && (
        <p
          data-testid={IDS.error}
          role="alert"
          className={view ? 'text-[#b91c1c]' : 'text-[#fca5a5]'}
        >
          {response.error !== null ? openResponseErrorSentence(response.error.code, t) : notSent(t)}
        </p>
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
