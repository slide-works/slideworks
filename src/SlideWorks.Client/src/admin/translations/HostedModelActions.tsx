import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { api } from '../../api/client';
import { focusAddButton } from './AddOpenRouterModel';
import { refusalText } from './busyText';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import type { AdminModelCard, AdminTranslationsPartProps, AdminTranslationsView } from './types';
import { ADMIN_TRANSLATIONS_API } from './useAdminTranslations';

// The foot of an OpenRouter card (SW-1261 C11): Remove, then an inline confirm. A soft delete on the server; pairs on
// the model go to the default. Self-hosted cards come from the config, so they get nothing here.
export function HostedModelActions({
  card,
  apply,
  toast,
}: AdminTranslationsPartProps & { card: AdminModelCard }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sent = useRef(false);
  const remove = useRef<HTMLButtonElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);

  if (card.adapter !== 'openRouter') return null;

  async function confirm() {
    if (sent.current) return;
    sent.current = true;
    setBusy(true);
    setError(null);
    const message = await apply(
      api.del<AdminTranslationsView>(
        `${ADMIN_TRANSLATIONS_API}/models/${encodeURIComponent(card.id)}`,
      ),
    );
    sent.current = false;
    setBusy(false);
    if (message === null) {
      toast(`Removed ${card.displayName}.`);
      // The card is gone: focus goes to the add button, which is still there (aria-disabled when there is no key).
      focusAddButton();
      return;
    }
    // Rendered at once: after an await, React may draw later than the next frame, and there would be nothing to focus.
    flushSync(() => {
      setError(refusalText(message));
      setConfirming(false);
    });
    alert.current?.focus();
  }

  return (
    <div className="mt-1 grid gap-1.5 border-t border-edge pt-2">
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>{`Remove ${card.displayName}? Pairs on it go to the default.`}</span>
          <button
            type="button"
            data-testid={IDS.modelRemoveConfirm}
            disabled={busy}
            className="btn-danger"
            onClick={() => void confirm()}
          >
            Remove
          </button>
          <button
            type="button"
            data-testid={IDS.modelRemoveCancel}
            disabled={busy}
            className="btn-ghost"
            onClick={() => {
              setConfirming(false);
              requestAnimationFrame(() => remove.current?.focus());
            }}
          >
            Cancel
          </button>
        </div>
      ) : (
        <div>
          <button
            ref={remove}
            type="button"
            data-testid={IDS.modelRemove}
            aria-label={`Remove ${card.displayName}`}
            className="btn-ghost"
            onClick={() => {
              setError(null);
              setConfirming(true);
            }}
          >
            Remove
          </button>
        </div>
      )}
      {error !== null && (
        <p
          ref={alert}
          role="alert"
          tabIndex={-1}
          data-testid={IDS.modelRemoveError}
          className="text-meta text-bad outline-none"
        >
          {error}
        </p>
      )}
    </div>
  );
}
