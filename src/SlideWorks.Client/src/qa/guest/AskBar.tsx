import { useT } from '../../i18n/useT';
import { QA_LIST_TEST_IDS } from '../testIds';
import { useAskSheet } from './AskSheetContext';
import { useQuestions } from './useQuestions';

// The Ask button under the list, which stays in view and opens the sheet with useAskSheet().show(). It shows only once a
// read has said the room can ask: before the first read lands (and after a failed one) the room is unknown, and asking
// is replaced by the list's closed or off-here line when the room can't ask. Over it, while the sheet is closed, the note
// that a question is still waiting to send.
export function AskBar() {
  const { room, asking } = useQuestions();
  const sheet = useAskSheet();
  const t = useT();
  const waiting = asking === 'queued' && !sheet.open;
  const canAsk = room?.questions === 'open';
  if (!waiting && !canAsk) return null;
  return (
    <div data-testid={QA_LIST_TEST_IDS.askBar} className="flex shrink-0 flex-col gap-2">
      {waiting && (
        <p
          role="status"
          className="rounded-[10px] bg-[#fef3c7] px-3 py-2 text-[12px] leading-[1.4] font-semibold text-[#92400e]"
        >
          {t(
            'Not sent yet. Your question is kept on this phone and sends by itself when the connection is back.',
          )}
        </p>
      )}
      {canAsk && (
        <button
          type="button"
          data-testid={QA_LIST_TEST_IDS.ask}
          onClick={sheet.show}
          className="flex min-h-[46px] cursor-pointer items-center justify-center rounded-xl bg-(--sw-accent) px-3 text-[15px] font-bold text-(--sw-on-accent) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-glow)"
        >
          {t('Ask a question')}
        </button>
      )}
    </div>
  );
}
