import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CaptionDebugSwitch } from '../admin/translations/CaptionDebugSwitch';
import { TranslationLogTab } from '../admin/translations/log/TranslationLogTab';
import { PartErrorBoundary } from '../admin/translations/PartErrorBoundary';
import { ModelsTab } from '../admin/translations/ModelsTab';
import { SpeechTab } from '../admin/translations/SpeechTab';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from '../admin/translations/testIds';
import { TryTab } from '../admin/translations/TryTab';
import type { AdminTranslationsPartProps } from '../admin/translations/types';
import { useAdminTranslations } from '../admin/translations/useAdminTranslations';
import { AdminSubNav } from '../components/AdminSubNav';
import { Toast } from '../components/Toast';
import { useToast } from '../components/useToast';

type Tab = 'models' | 'try' | 'speech' | 'log';

const TABS: { tab: Tab; label: string; testId: string }[] = [
  { tab: 'models', label: 'Models and pairs', testId: IDS.tabModels },
  { tab: 'try', label: 'Try it', testId: IDS.tabTry },
  { tab: 'speech', label: 'Speech to text', testId: IDS.tabSpeech },
  { tab: 'log', label: 'Translation log', testId: IDS.tabLog },
];

// ?tab=models|try|speech|log opens that tab; a missing or unknown value opens Models and pairs (SW-1462 C6).
const tabOf = (value: string | null): Tab => TABS.find(({ tab }) => tab === value)?.tab ?? 'models';

const tabId = (tab: Tab) => `admin-translations-tab-button-${tab}`;
const panelId = (tab: Tab) => `admin-translations-panel-${tab}`;

// /admin/translations (SW-943): which model translates which languages. The page owns the one read of the view
// (useAdminTranslations) and the one toast, and hands { view, apply, toast } to each tab's part; no part reads the view
// itself. Every write answers with the refreshed view, which replaces this one.
export function AdminTranslationsPage() {
  const { state, apply } = useAdminTranslations();
  const { message, toast } = useToast();
  const [params] = useSearchParams();
  const [open, setOpen] = useState<Tab>(() => tabOf(params.get('tab')));
  // Once opened, Try it stays mounted: its answers and Earlier tries last for this visit (SW-1860 D3).
  const [tried, setTried] = useState(false);
  if (open === 'try' && !tried) setTried(true);

  // Below 640 px the tab row scrolls sideways: keep the open tab in view. Only the row moves, never the page.
  const tabRow = useRef<HTMLDivElement>(null);
  const loaded = state.kind === 'loaded';
  useEffect(() => {
    const reveal = () => {
      const row = tabRow.current;
      const tab = document.getElementById(tabId(open));
      if (!row || !tab) return;
      const outer = row.getBoundingClientRect();
      const inner = tab.getBoundingClientRect();
      if (inner.right > outer.right) row.scrollLeft += inner.right - outer.right;
      else if (inner.left < outer.left) row.scrollLeft -= outer.left - inner.left;
    };
    reveal();
    // The tabs change width when the font arrives.
    void document.fonts.ready.then(reveal);
  }, [loaded, open]);

  // Left and Right move along the tab row and wrap; Home and End go to its ends.
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, from: Tab) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const at = TABS.findIndex(({ tab }) => tab === from);
    const targets: Record<string, number> = {
      ArrowRight: (at + 1) % TABS.length,
      ArrowLeft: (at + TABS.length - 1) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    };
    const to = targets[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setOpen(TABS[to].tab);
    document.getElementById(tabId(TABS[to].tab))?.focus();
  };

  if (state.kind === 'failed') {
    return (
      <section data-testid={IDS.page} className="grid grid-cols-1 gap-3">
        <AdminSubNav />
        <h2 className="text-lg font-bold tracking-tight text-ink">
          {state.adminsOnly ? 'Admins only' : 'Translations'}
        </h2>
        <p role="alert" data-testid={IDS.failed} className="panel px-4 py-3 text-meta text-bad">
          {state.message}
        </p>
      </section>
    );
  }

  const props: AdminTranslationsPartProps | null =
    state.kind === 'loaded' ? { view: state.view, apply, toast } : null;

  return (
    <section data-testid={IDS.page} className="grid grid-cols-1 gap-5">
      <AdminSubNav />
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-lg font-bold tracking-tight text-ink">Translations</h2>
        <p className="text-meta text-ink-muted">
          Which model translates which languages. Changes apply to the next sentence.
        </p>
      </header>
      {props === null ? (
        <p data-testid={IDS.loading} className="text-meta text-ink-muted">
          Loading…
        </p>
      ) : (
        <>
          <CaptionDebugSwitch {...props} />
          <div
            ref={tabRow}
            role="tablist"
            aria-label="Translations"
            className="flex flex-wrap gap-1 border-b border-edge max-sm:flex-nowrap max-sm:overflow-x-auto"
          >
            {TABS.map(({ tab, label, testId }) => (
              <button
                key={tab}
                type="button"
                role="tab"
                id={tabId(tab)}
                aria-selected={tab === open}
                aria-controls={tab === open ? panelId(tab) : undefined}
                tabIndex={tab === open ? 0 : -1}
                data-testid={testId}
                onKeyDown={(event) => onTabKey(event, tab)}
                onClick={() => setOpen(tab)}
                className={`-mb-px border-b-2 px-3 py-2 text-meta font-medium pointer-coarse:min-h-11 max-sm:mb-0 max-sm:shrink-0 max-sm:whitespace-nowrap max-sm:focus-visible:-outline-offset-2 ${
                  tab === open
                    ? 'border-accent text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div role="tabpanel" id={panelId(open)} aria-labelledby={tabId(open)} tabIndex={0}>
            {/* With no models the hidden tab would only repeat the Models tab's card. */}
            {(open === 'try' || (tried && props.view.models.length > 0)) && (
              <div hidden={open !== 'try'}>
                <PartErrorBoundary>
                  <TryTab {...props} />
                </PartErrorBoundary>
              </div>
            )}
            {open !== 'try' && (
              <PartErrorBoundary key={open}>
                {open === 'models' && <ModelsTab {...props} />}
                {open === 'speech' && <SpeechTab />}
                {open === 'log' && <TranslationLogTab {...props} />}
              </PartErrorBoundary>
            )}
          </div>
        </>
      )}
      <Toast message={message} />
    </section>
  );
}
