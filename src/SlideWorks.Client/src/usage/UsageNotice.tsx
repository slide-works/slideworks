import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { acknowledgeUsage, onUsageAnswered, usageError } from './adminUsage';
import { ADMIN_USAGE_TEST_IDS as IDS } from './testIds';

// Tells an admin that usage counts are on, above every page until an admin answers: OK here, or the switch on
// /admin/usage, where it isn't shown.
export function UsageNotice() {
  const [answered, setAnswered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { pathname } = useLocation();

  useEffect(() => onUsageAnswered(() => setAnswered(true)), []);

  async function acknowledge() {
    setBusy(true);
    setError(null);
    try {
      await acknowledgeUsage();
    } catch (failure) {
      setError(usageError(failure));
      setBusy(false);
    }
  }

  if (answered || pathname === '/admin/usage') return null;
  return (
    <section
      aria-label="Usage counts"
      data-testid={IDS.notice}
      className="border-b border-edge bg-panel-2"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-meta text-ink sm:px-6">
        <p className="min-w-0 flex-1 basis-72">
          This server tells the makers of SlideWorks which features get used. Names, emails and
          what&apos;s in your decks are never sent.
        </p>
        <div className="flex items-center gap-3">
          <Link to="/admin/usage" className="tap font-medium">
            See what&apos;s sent or turn it off
          </Link>
          <button
            type="button"
            data-testid={IDS.noticeOk}
            className="btn-ghost"
            disabled={busy}
            onClick={() => void acknowledge()}
          >
            OK
          </button>
        </div>
        {error !== null && (
          <p role="alert" data-testid={IDS.noticeError} className="basis-full text-bad">
            {error}
          </p>
        )}
      </div>
    </section>
  );
}
