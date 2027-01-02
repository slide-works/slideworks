import { useState } from 'react';
import type { AdminUsageView } from '../api/types';
import { saveUsage, usageError } from './adminUsage';
import { ADMIN_USAGE_TEST_IDS as IDS } from './testIds';
import { startUsage } from './usage';

// The switch, which saves at once, and what is sent while it is on.
export function UsageCard({
  view,
  onSaved,
}: {
  view: AdminUsageView;
  onSaved: (view: AdminUsageView) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(on: boolean) {
    setBusy(true);
    setError(null);
    try {
      onSaved(await saveUsage(on));
      // This page stops at once. Turned on, it starts the next time a page loads, as every other open page does.
      if (!on) startUsage(null);
    } catch (failure) {
      setError(usageError(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid max-w-2xl gap-4 text-meta">
      <div className="grid gap-1">
        <h2 className="text-lg font-bold tracking-tight text-ink">Usage counts</h2>
        <p className="text-ink-muted">
          SlideWorks can tell its makers which features people use, so they know what to work on.
          The counts go to <span className="wrap-anywhere text-ink">{view.collector}</span>.
        </p>
      </div>
      <section className="panel grid gap-1 px-4 py-3">
        <label className="flex items-center gap-2 font-semibold text-ink pointer-coarse:min-h-11">
          <input
            type="checkbox"
            role="switch"
            data-testid={IDS.toggle}
            checked={view.on && !view.lockedOff}
            disabled={busy || view.lockedOff}
            onChange={(event) => void change(event.target.checked)}
            className="disabled:opacity-60"
          />
          Send usage counts
        </label>
        {view.lockedOff ? (
          <p data-testid={IDS.locked} className="text-ink-muted">
            Turned off in this server&apos;s settings, with <code>Findings__Enabled</code>. It can
            only be turned on there.
          </p>
        ) : (
          <p className="text-ink-muted">
            A change applies to agents at once, and to a page that is already open when it is
            reloaded.
          </p>
        )}
        {error !== null && (
          <p role="alert" data-testid={IDS.error} className="text-bad">
            {error}
          </p>
        )}
      </section>
      <section className="panel grid gap-2 px-4 py-3 text-ink-muted">
        <h3 className="font-semibold text-ink">What is sent</h3>
        <ul className="grid list-disc gap-1 pl-5">
          <li>
            That someone created, shared or exported a deck, started a talk or started a quick poll.
            For a share, whether it was with named people or by link.
          </li>
          <li>
            The name of each tool an agent calls, whether it worked and how long it took, with what
            the agent&apos;s app says it is: its name, its version, and its <code>User-Agent</code>{' '}
            and <code>originator</code> headers.
          </li>
          <li>
            When it happened, this server&apos;s address, and the person&apos;s id in SlideWorks.
            The id is a random code, and the collector keeps only a hash of it.
          </li>
          <li>
            For counts from a page, what a browser adds to any request: its version, its language
            and the IP address.
          </li>
        </ul>
        <h3 className="font-semibold text-ink">What is never sent</h3>
        <p>
          Names, email addresses, deck titles, slides, notes, questions, votes, or what an agent
          asks a tool and gets back. Guests and the phone app aren&apos;t counted.
        </p>
      </section>
    </div>
  );
}
