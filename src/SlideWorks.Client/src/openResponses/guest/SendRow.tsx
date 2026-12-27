import { useT } from '../../i18n/useT';
import { OPEN_RESPONSE_TEST_IDS as IDS } from '../testIds';
import { SEND } from './cardLook';

// The card's Send button, with "Answer sent" beside it once a send got through: the boxes empty on a send. The status
// line is there before it says anything, so a screen reader hears the words arrive.
export function SendRow({ disabled, sent }: { disabled: boolean; sent: boolean }) {
  const t = useT();
  return (
    <div className="flex items-center">
      <button
        type="submit"
        data-testid={IDS.submit}
        disabled={disabled}
        className={`flex-1 ${SEND}`}
      >
        {t('Send')}
      </button>
      <span
        data-testid={IDS.sent}
        role="status"
        className="font-semibold text-(--sw-good-ink) not-empty:ml-3"
      >
        {sent ? t('Answer sent') : null}
      </span>
    </div>
  );
}
