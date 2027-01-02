import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ApiError, api } from '../api/client';
import type { DeckPageLook, DeckPageView } from '../api/types';
import { SharingDialog } from '../components/SharingDialog';
import { useLeaveGuard } from '../components/unsaved/useLeaveGuard';
import { DeckFilesDialog } from '../deckFiles/DeckFilesDialog';
import type { DeckFileView } from '../deckFiles/types';
import { DeckFilesContext, useDeckFiles } from '../deckFiles/useDeckFiles';
import { DECK_FILES_TEST_IDS as FILES_IDS } from '../deckFiles/testIds';
import type { FeedbackSlideThreads } from '../feedback/useFeedback';
import { LookPanel } from '../look/LookPanel';
import { QaControlLive } from '../qa/presenter/QaControlLive';
import { QaSettingsCard } from '../qa/presenter/QaSettingsCard';
import { QuickPollsCard } from '../quickPolls/deck/QuickPollsCard';
import { JoinProvider } from '../slides/JoinContext';
import { TranslationsCard } from '../translations/card/TranslationsCard';
import { useDeckRealtime } from '../realtime/useDeckRealtime';
import { useReReadOnJoin } from '../realtime/useReReadOnJoin';
import { ActivityFeed } from './deck/ActivityFeed';
import { DeckHeader } from './deck/DeckHeader';
import { SubtitleCorrections } from './deck/corrections/SubtitleCorrections';
import { openFeedbackCounts } from '../feedback/openFeedbackCounts';
import { SlideDialog } from './deck/SlideDialog';
import { SLIDE_DIALOG_TEST_IDS } from './deck/testIds';
import { SideCard } from './deck/SideCard';
import { SlideGrid } from './deck/SlideGrid';
import { useSlideChecks, type Measure } from './deck/useSlideChecks';
import { QuizResultsLink } from './quizResults/QuizResultsLink';
import { measureSlide } from '../checks/measureSlide';

type Load =
  | { kind: 'loading' }
  | { kind: 'loaded'; view: DeckPageView }
  | { kind: 'notFound' }
  | { kind: 'failed'; message: string };

// The slide a /decks/{id}#7 address names; null for any other hash.
const slideInHash = (hash: string) => (/^#[1-9]\d*$/.test(hash) ? Number(hash.slice(1)) : null);

// /decks/:id: the deck page, from one GET /api/decks/{id} (DeckPageView): the
// slide grid as real thumbnails, the latest activity, Share and Present. A clicked
// slide opens in a dialog whose number is in the address (#7), so Back closes it.
// It re-reads when the deck changes.
export function DeckPage({ measure = measureSlide }: { measure?: Measure }) {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const activeDeck = useRef<string | null>(null);
  useLayoutEffect(() => {
    activeDeck.current = id;
    return () => {
      activeDeck.current = null;
    };
  }, [id]);
  // Each read is stamped with its deck, so another deck's result never shows.
  const [result, setResult] = useState<{ id: string; load: Load } | null>(null);
  const load: Load = result?.id === id ? result.load : { kind: 'loading' };
  const location = useLocation();
  const asked = slideInHash(location.hash);
  // The thumbnail outlined in the grid: the one last opened or closed. It stays put while the dialog steps.
  const [marked, setMarked] = useState({ id, number: 0 });
  // The number the address held when the dialog last showed a slide, to tell a slide deleted under the open dialog
  // (the last one shows) from an address the deck never had (the grid shows).
  const [shown, setShown] = useState<{ id: string; number: number } | null>(null);
  const [sharing, setSharing] = useState(false);

  // Latest wins: every read takes the next number, and only the newest read's
  // answer is shown, so a re-read (DeckChanged, a sharing save) that overlaps
  // another or outlives a move to another deck never lands an older snapshot.
  // A read overtaken by another settles when that one does.
  const latest = useRef(0);
  const newest = useRef({ seq: 0, settled: Promise.resolve() });
  // The deck whose delete dialog asked for its list again. Until a read of it works or the dialog closes, one that fails
  // leaves it shown, and the dialog with it. A deck that is gone still says so.
  const keepShown = useRef<string | null>(null);

  const read = useCallback(() => {
    const seq = ++latest.current;
    const show = (next: Load) => {
      if (seq === latest.current) setResult({ id, load: next });
    };
    const answered = api.get<DeckPageView>(`/api/decks/${encodeURIComponent(id)}`).then(
      (view) => {
        if (seq === latest.current) keepShown.current = null;
        // During a rolling upgrade a server without parents can answer: it has no decks inside.
        show({ kind: 'loaded', view: { ...view, decksInside: view.decksInside ?? [] } });
      },
      (error: unknown) => {
        if (error instanceof ApiError && error.status === 404) show({ kind: 'notFound' });
        else if (keepShown.current !== id)
          show({
            kind: 'failed',
            message: error instanceof ApiError ? error.message : "Can't reach SlideWorks.",
          });
      },
    );
    const settled: Promise<void> = answered.then(() =>
      newest.current.seq > seq ? newest.current.settled : undefined,
    );
    newest.current = { seq, settled };
    return settled;
  }, [id]);

  const readForDelete = useCallback(() => {
    keepShown.current = id;
    return read();
  }, [id, read]);
  const onDeleteClosed = useCallback(() => {
    keepShown.current = null;
  }, []);

  const reReadOnJoin = useReReadOnJoin(read, latest);

  // D12: the slide list's open-feedback-count badge. A plain read, not useFeedback: that hook keeps its own live
  // subscription (subscribeToDeck joins the deck again for every caller, not just the page's first), which would
  // double the page's join for as long as it is open. This reads the same GET .../feedback instead, piggybacking on
  // the deck subscription DeckPage already holds below.
  const [feedbackSlides, setFeedbackSlides] = useState<FeedbackSlideThreads[] | null>(null);
  // Another deck starts with no counts: the same render-time reset as useFeedback's shownDeck.
  const [feedbackDeck, setFeedbackDeck] = useState(id);
  if (feedbackDeck !== id) {
    setFeedbackDeck(id);
    setFeedbackSlides(null);
  }
  const latestFeedbackDeck = useRef(id);
  useEffect(() => {
    latestFeedbackDeck.current = id;
  }, [id]);
  const readFeedback = useCallback(() => {
    const forDeck = id;
    api
      .get<{ slides: FeedbackSlideThreads[] }>(`/api/decks/${encodeURIComponent(id)}/feedback`)
      .then(
        (view) => {
          if (latestFeedbackDeck.current === forDeck) setFeedbackSlides(view.slides);
        },
        () => undefined, // The badge simply shows nothing until the next successful read.
      );
  }, [id]);
  useEffect(() => {
    readFeedback();
  }, [readFeedback]);
  const feedbackCounts = useMemo(() => openFeedbackCounts(feedbackSlides), [feedbackSlides]);

  // Goes up when a talk may have ended, which changes no revision: on liveChanged, and on a join, since a reconnect
  // may have missed one.
  const [talkChanges, setTalkChanges] = useState(0);
  const talkChanged = () => setTalkChanges((value) => value + 1);
  // Goes up when a file's detail may have changed: on filesChanged, and on a join.
  const [filesSignal, setFilesSignal] = useState(0);
  const filesChanged = () => setFilesSignal((value) => value + 1);

  useDeckRealtime(
    id,
    (event) => {
      void read();
      if ((event as unknown as { type: string }).type === 'feedbackChanged') void readFeedback();
      if (event.type === 'liveChanged') talkChanged();
      if (event.type === 'filesChanged') filesChanged();
    },
    () => {
      talkChanged();
      filesChanged();
      reReadOnJoin();
    },
  );

  const root = useRef<HTMLElement>(null);
  const checks = useSlideChecks(root, load.kind === 'loaded' ? load.view : null, measure);

  // A saved look shows at once; the DeckChanged re-read brings the new revision.
  const showLook = useCallback(
    (look: DeckPageLook) =>
      setResult((current) =>
        current?.id === id && current.load.kind === 'loaded'
          ? { id, load: { kind: 'loaded', view: { ...current.load.view, look } } }
          : current,
      ),
    [id],
  );

  const slides = load.kind === 'loaded' ? load.view.slides : null;

  const showFiles = useCallback(
    (deck: string, update: (items: DeckFileView[]) => DeckFileView[]) =>
      setResult((current) => {
        if (current?.id !== deck || current.load.kind !== 'loaded') return current;
        const { view } = current.load;
        const files = { ...view.files, items: update(view.files.items) };
        return { id: deck, load: { kind: 'loaded', view: { ...view, files } } };
      }),
    [],
  );
  const loadedView = load.kind === 'loaded' ? load.view : null;
  const files = useDeckFiles(id, {
    view: loadedView?.files ?? null,
    title: loadedView?.title ?? '',
    slides: loadedView?.slides ?? [],
    show: showFiles,
    reread: () => void read(),
    signal: filesSignal,
  });
  // An upload that is going, or waiting for an answer, would be lost by leaving.
  const guard = useLeaveGuard({
    unsaved: files.uploads.some((upload) => upload.state !== 'refused'),
    what: 'upload',
    failed: files.uploads.filter((upload) => upload.state === 'refused').length,
  });
  const onDeleted = () => {
    if (activeDeck.current === id) guard.leave(() => void navigate('/decks', { replace: true }));
  };
  // Closing the Files window returns focus to what opened it. If that has gone, the slide window's title takes it while
  // that window is open (the header is inert behind it, and the arrows are heard only inside it), else the header button.
  const filesOpen = files.window !== null;
  const wasFilesOpen = useRef(false);
  useEffect(() => {
    if (wasFilesOpen.current && !filesOpen && document.activeElement === document.body) {
      const find = (testId: string) =>
        root.current?.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
      (find(SLIDE_DIALOG_TEST_IDS.title) ?? find(FILES_IDS.button))?.focus();
    }
    wasFilesOpen.current = filesOpen;
  }, [filesOpen]);
  const wasShown = shown?.id === id ? shown.number : null;
  const open =
    slides?.find((candidate) => candidate.number === asked) ??
    (asked !== null && asked === wasShown ? slides?.at(-1) : undefined);
  const openNumber = open?.number ?? null;
  if (slides !== null && (open ? asked : null) !== wasShown) {
    setShown(open && asked !== null ? { id, number: asked } : null);
    if (!open && wasShown !== null) setMarked({ id, number: wasShown });
  }

  // The pushed entry carries this state, so closing goes back over it; an address opened directly has none.
  const pushed = (location.state as { slideDialog?: boolean } | null)?.slideDialog === true;
  const toSlide = useCallback(
    (number: number | null, options: { replace?: boolean; state?: unknown }) =>
      void navigate(
        { search: location.search, hash: number === null ? '' : `#${number}` },
        options,
      ),
    [navigate, location.search],
  );
  const openSlide = useCallback(
    (number: number) => {
      setMarked({ id, number });
      toSlide(number, { state: { slideDialog: true } });
    },
    [id, toSlide],
  );
  // Going back takes a moment to land; a second Esc in that time must not go back again.
  const closing = useRef(false);
  useEffect(() => {
    closing.current = false;
  }, [location.key]);
  const closeSlide = () => {
    if (closing.current) return;
    closing.current = true;
    if (pushed) void navigate(-1);
    else toSlide(null, { replace: true });
  };

  // A deleted slide's number gives way to the one now showing.
  useEffect(() => {
    if (openNumber !== null && openNumber !== asked)
      toSlide(openNumber, { replace: true, state: location.state });
  }, [openNumber, asked, toSlide, location.state]);

  // Closing puts focus on the thumbnail of the slide that was open, scrolled into view if it is not. A frame later, so
  // the browser's own scroll restore on Back has happened.
  const lastOpen = useRef<{ id: string; number: number } | null>(null);
  useEffect(() => {
    const left = lastOpen.current;
    lastOpen.current = openNumber === null ? null : { id, number: openNumber };
    if (openNumber !== null || left === null || left.id !== id) return;
    requestAnimationFrame(() => {
      const thumb = root.current?.querySelector<HTMLElement>(
        `[data-testid="deck-thumb"][data-slide="${left.number}"] [data-testid="deck-thumb-select"]`,
      );
      thumb?.scrollIntoView({ block: 'nearest' });
      thumb?.focus({ preventScroll: true });
    });
  }, [id, openNumber]);

  if (load.kind === 'notFound') {
    return (
      <section
        data-testid="deck-page"
        className="grid justify-items-center gap-2 py-16 text-center"
      >
        <h2 data-testid="deck-not-found" className="page-title">
          Deck not found
        </h2>
        <p className="text-meta text-ink-muted">
          It may have been deleted, or it isn't yours to open.
        </p>
        <Link to="/decks" className="text-meta text-accent">
          Back to your decks
        </Link>
        {guard.dialog}
      </section>
    );
  }

  if (load.kind !== 'loaded') {
    return (
      <section data-testid="deck-page">
        {load.kind === 'loading' && (
          <p
            role="status"
            data-testid="deck-loading"
            className="panel px-4 py-3 text-meta text-ink-muted"
          >
            Loading deck…
          </p>
        )}
        {load.kind === 'failed' && (
          <p role="alert" data-testid="deck-error" className="panel px-4 py-3 text-meta text-bad">
            {load.message}
          </p>
        )}
        {guard.dialog}
      </section>
    );
  }

  const { view } = load;

  const page = (
    <>
      <DeckHeader
        view={view}
        onShare={() => setSharing(true)}
        onDeleted={onDeleted}
        reread={readForDelete}
        onDeleteClosed={onDeleteClosed}
        onTalkLengthSaved={() => void read()}
      />
      {/* Only a deck with a quiz slide asks: the page is for people who can present, and knows its layouts. */}
      {view.canEdit && view.slides.some((slide) => slide.layout === 'quiz') && (
        <QuizResultsLink key={view.id} deckId={view.id} />
      )}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <SlideGrid
          view={view}
          findings={checks.bySlide}
          measured={checks.measured}
          selected={marked.id === id ? marked.number : 0}
          onSelect={openSlide}
          feedbackCounts={feedbackCounts}
        />
        {/* min-w-0 on each card: nothing in one may make the column wider than its track. */}
        <div className="grid grid-cols-1 gap-4 *:min-w-0">
          <ActivityFeed key={view.id} rows={view.activity} />
          {/* A person who can edit the deck can present it; nobody else's page asks. */}
          {view.canEdit && (
            <QuickPollsCard
              // Not view.id alone: ActivityFeed beside it has that key.
              key={`quick-polls-${view.id}`}
              deckId={view.id}
              revision={view.revision}
              talkChanges={talkChanges}
              onSaved={() => void read()}
            />
          )}
          {view.canEdit && (
            <SideCard anchor="look" name="Look">
              <LookPanel deck={view} onSaved={showLook} />
            </SideCard>
          )}
          {view.canEdit && (
            <>
              <SideCard anchor="audience-questions" name="Q&A and reactions">
                <QaSettingsCard deckId={view.id} />
              </SideCard>
              {/* Keyed by deck: another deck gets a fresh card, so a save still running for the old deck can't reach it. */}
              <SideCard key={view.id} anchor="translations" name="Translations">
                <TranslationsCard deckId={view.id} revision={view.revision} />
              </SideCard>
            </>
          )}
          {view.isOwner && (
            <SideCard anchor="subtitle-corrections" name="Subtitle corrections">
              <SubtitleCorrections deckId={view.id} />
            </SideCard>
          )}
        </div>
      </div>
      {open && (
        <SlideDialog
          view={view}
          slide={open}
          findings={checks.bySlide.get(open.number) ?? []}
          unchecked={checks.unchecked.has(open.number)}
          openFeedbackCount={feedbackCounts.get(open.number)?.open}
          onStep={(number) => toSlide(number, { replace: true, state: location.state })}
          onClose={closeSlide}
        />
      )}
      {/* After the slide's window and beside it, so it opens over it and its keys stay its own. */}
      <DeckFilesDialog />
    </>
  );

  return (
    <JoinProvider deckId={view.id} join={view.join} owner={view.canEdit}>
      {/* null for a person who can't edit: no button, paperclip or section, whatever the view holds. */}
      <DeckFilesContext.Provider value={view.canEdit ? files : null}>
        <section
          ref={root}
          data-testid="deck-page"
          data-deck-id={view.id}
          className="grid grid-cols-1 gap-5"
        >
          {/* One Q&A control for the card and the dialog's switches. */}
          {view.canEdit ? (
            <QaControlLive deckId={view.id} slide={null}>
              {page}
            </QaControlLive>
          ) : (
            page
          )}
          <SharingDialog
            deckId={view.id}
            open={sharing}
            onClose={() => setSharing(false)}
            onSaved={() => void read()}
          />
          {guard.dialog}
        </section>
      </DeckFilesContext.Provider>
    </JoinProvider>
  );
}
