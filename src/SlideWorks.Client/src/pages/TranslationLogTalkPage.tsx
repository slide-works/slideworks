import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AdminSubNav } from '../components/AdminSubNav';
import { ClearTalkDialog } from '../admin/translations/log/talk/ClearTalkDialog';
import { TalkTable } from '../admin/translations/log/talk/TalkTable';
import { TRANSLATION_LOG_TALK_TEST_IDS as IDS } from '../admin/translations/log/talk/testIds';
import {
  TALK_LOAD_FAILED,
  TRANSLATION_LOG_API,
  useTranslationLogTalk,
} from '../admin/translations/log/talk/useTranslationLogTalk';

const LOG_TAB = '/admin/translations?tab=log';

// /admin/translations/log/:runId (SW-1462 A2): one talk's logged lines side by side, a toggle for models and timings,
// the CSV and JSON downloads (plain links, no fetch) and "Clear this talk's text".
export function TranslationLogTalkPage() {
  const { runId = '' } = useParams();
  // Keyed by run id, so a route change to another talk starts with a fresh load, toggle and dialog.
  return <TranslationLogTalkContent key={runId} runId={runId} />;
}

function TranslationLogTalkContent({ runId }: { runId: string }) {
  const navigate = useNavigate();
  const { state, reload } = useTranslationLogTalk(runId);
  const [showModels, setShowModels] = useState(false);
  const [clearing, setClearing] = useState(false);

  const back = (
    <Link data-testid={IDS.back} to={LOG_TAB} className="tap text-meta">
      Back to the log
    </Link>
  );

  if (state.kind === 'notFound' || state.kind === 'failed') {
    return (
      <section data-testid={IDS.page} className="grid gap-3">
        <AdminSubNav />
        <div>{back}</div>
        <div role="alert" data-testid={IDS.failed} className="panel grid gap-3 px-4 py-3 text-meta">
          <p className="text-bad">{state.kind === 'notFound' ? state.message : TALK_LOAD_FAILED}</p>
          {state.kind === 'failed' && (
            <div>
              <button type="button" data-testid={IDS.retry} className="btn-ghost" onClick={reload}>
                Try again
              </button>
            </div>
          )}
        </div>
      </section>
    );
  }

  if (state.kind === 'loading') {
    return (
      <section data-testid={IDS.page} className="grid gap-3">
        <AdminSubNav />
        <p data-testid={IDS.loading} role="status" className="text-meta text-ink-muted">
          Loading…
        </p>
      </section>
    );
  }

  const { view } = state;
  const exportHref = (format: 'csv' | 'json') =>
    `${TRANSLATION_LOG_API}/${view.runId}/export?format=${format}`;
  return (
    <section data-testid={IDS.page} className="grid gap-4">
      <AdminSubNav />
      <div className="grid gap-1">
        {back}
        <h2
          data-testid={IDS.title}
          className="text-lg font-bold tracking-tight wrap-anywhere text-ink"
        >
          {view.deckTitle}
        </h2>
        <p data-testid={IDS.subline} className="text-meta text-ink-muted">
          {view.started} · {view.lines.length} lines
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-meta">
          <input
            type="checkbox"
            data-testid={IDS.modelsToggle}
            checked={showModels}
            onChange={(event) => setShowModels(event.target.checked)}
          />
          Show models and timings
        </label>
        <a data-testid={IDS.downloadCsv} href={exportHref('csv')} download className="btn-ghost">
          Download CSV
        </a>
        <a data-testid={IDS.downloadJson} href={exportHref('json')} download className="btn-ghost">
          Download JSON
        </a>
        <button
          type="button"
          data-testid={IDS.clear}
          className="btn-ghost"
          onClick={() => setClearing(true)}
        >
          Clear this talk&apos;s text
        </button>
      </div>
      <TalkTable view={view} showModels={showModels} />
      <ClearTalkDialog
        runId={view.runId}
        open={clearing}
        onClose={(cleared) => {
          setClearing(false);
          if (cleared) void navigate(LOG_TAB);
        }}
      />
    </section>
  );
}
