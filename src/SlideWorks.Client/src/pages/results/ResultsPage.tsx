import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client';
import type { DeckPageView } from '../../api/types';
import { slideDeckOf } from '../deck/slideDeckOf';
import { getTalkList } from './api';
import { useCompare } from './compare/useCompare';
import { CsvButton } from './CsvButton';
import { LiveNote } from './LiveNote';
import { QuestionCard } from './QuestionCard';
import { SlidePicture } from './SlidePicture';
import { TalkFacts } from './TalkFacts';
import { TalkPickers } from './TalkPickers';
import { RESULTS_TEST_IDS as IDS } from './testIds';
import type { TalkList } from './types';
import { useResultsAddress } from './useResultsAddress';
import { useResultsRead } from './useResultsRead';
import { useTalk } from './useTalk';
import { leftOutLine } from './words';

// A card has a picture of its slide from this width on.
const PICTURES_QUERY = '(min-width: 40rem)';

function subscribe(changed: () => void) {
  const query = window.matchMedia(PICTURES_QUERY);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}

// The deck for the cards' pictures: read once, and only when the window has been wide enough for them. Null on a narrow
// window, until it is read, and when it can't be: the cards then have no pictures.
function usePictures(deckId: string) {
  const wide = useSyncExternalStore(subscribe, () => window.matchMedia(PICTURES_QUERY).matches);
  const [wanted, setWanted] = useState(wide);
  if (wide && !wanted) setWanted(true);
  const read = useResultsRead<DeckPageView>(`${deckId}/${wanted}`, () =>
    wanted
      ? api.get<DeckPageView>(`/api/decks/${encodeURIComponent(deckId)}`)
      : new Promise<never>(() => undefined),
  );
  return wide && read.state === 'loaded' ? read.value : null;
}

// For a block that a refused read takes away: put the ref on it, and a focus that was inside goes to `target()` instead
// of dropping to the page.
function useFocusKeeper(target: () => HTMLElement | null) {
  const lost = useRef(false);
  const ref = useCallback((block: HTMLDivElement) => {
    // Runs before the block leaves the page, while it still has the focus.
    return () => {
      if (block.contains(document.activeElement)) lost.current = true;
    };
  }, []);
  useLayoutEffect(() => {
    if (!lost.current) return;
    lost.current = false;
    target()?.focus();
  });
  return ref;
}

function Notice({ id, title, text }: { id: string; title: string; text: string }) {
  return (
    <div data-testid={id} className="panel grid gap-1 px-4 py-3">
      <p className="text-meta font-semibold text-ink">{title}</p>
      <p className="text-meta text-ink-muted">{text}</p>
    </div>
  );
}

// /decks/:id/results (SW-12 K9): what the room answered in one talk, a card for each question.
export function ResultsPage() {
  const { id = '' } = useParams();
  const list = useResultsRead<TalkList>(id, () => getTalkList(id));
  const value = list.state === 'loaded' ? list.value : null;
  const { talk: talkId, compare, pickTalk, pickCompare } = useResultsAddress(value);
  const talk = useTalk(id, talkId, list.retry);
  const comparison = useCompare(id, value, talkId, compare);
  const deck = usePictures(id);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const keepFocus = useFocusKeeper(() => titleRef.current);

  const chosen = value?.talks.find((each) => each.id === talkId);
  const shown = talk.state === 'loaded' ? talk.value : null;
  // A talk that ended before its first read was never seen running, so useTalk says nothing and the list still calls it
  // live. Only a change here reads the list again, so a read that fails or still says live doesn't ask twice. When
  // useTalk says so too, it is in the same commit, and the two make one request.
  const listIsBehind = chosen?.live === true && shown?.live === false;
  const readList = list.retry;
  useEffect(() => {
    if (listIsBehind) readList();
  }, [listIsBehind, talkId, readList]);
  const failure = list.state === 'failed' ? list : talk.state === 'failed' ? talk : null;
  const forbidden = failure?.status === 403;
  const loading = !failure && (list.state === 'loading' || (chosen && !shown));
  // The same object until the deck is another one, so a memoised picture stays as it is.
  const slideDeck = useMemo(() => deck && slideDeckOf(deck), [deck]);

  const retry = () => {
    // The button goes while it reads again; the focus must not go with it.
    titleRef.current?.focus();
    (list.state === 'failed' ? list : talk).retry();
  };

  return (
    <section data-testid={IDS.page} className="grid grid-cols-1 gap-4">
      <div className="grid justify-items-start gap-1">
        <Link
          data-testid={IDS.back}
          to={`/decks/${encodeURIComponent(id)}`}
          className="tap text-meta"
        >
          Back to the deck
        </Link>
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <h2
            ref={titleRef}
            tabIndex={-1}
            data-testid={IDS.title}
            className="min-w-0 text-lg font-bold tracking-tight wrap-anywhere text-ink"
          >
            Results
            {value?.title && !forbidden && (
              <>
                : <bdi>{value.title}</bdi>
              </>
            )}
          </h2>
          {chosen && !forbidden && (
            <div ref={keepFocus} className="contents">
              <CsvButton deckId={id} talk={shown ?? chosen} />
            </div>
          )}
        </div>
      </div>
      {forbidden ? (
        <Notice
          id={IDS.forbidden}
          title="You can't see these results"
          text="Only people who can present this deck can. Ask the deck's owner to add you."
        />
      ) : (
        <div ref={keepFocus} className="contents">
          {value && talkId && (
            <TalkPickers
              talks={value.talks}
              talk={talkId}
              compare={compare}
              onTalk={pickTalk}
              onCompare={pickCompare}
            />
          )}
          {comparison.legend}
          {comparison.problem}
          {shown && <LiveNote live={shown.live} />}
          {loading && (
            <p data-testid={IDS.loading} role="status" className="text-meta text-ink-muted">
              Loading…
            </p>
          )}
          {failure && (
            <div
              data-testid={IDS.failed}
              className="panel grid justify-items-start gap-3 px-4 py-3"
            >
              <p role="alert" className="text-meta font-semibold wrap-anywhere text-bad">
                {failure.message}
              </p>
              <button type="button" data-testid={IDS.retry} className="btn-ghost" onClick={retry}>
                Try again
              </button>
            </div>
          )}
          {value && value.talks.length === 0 && (
            <Notice
              id={IDS.empty}
              title="No results yet"
              text="Go live and ask the room something. The answers will be here after the talk."
            />
          )}
          {shown && (
            <div ref={keepFocus} className="contents">
              <TalkFacts talk={shown} />
              {shown.questions.length === 0 && (
                <Notice
                  id={IDS.nothingYet}
                  title="Nothing to show yet"
                  text="Results show here once a question closes."
                />
              )}
              {shown.questions.map((question) => {
                const slide = deck?.slides.find((each) => each.id === question.slideId);
                return (
                  <QuestionCard
                    // By talk too: a round picked in one talk says nothing about another.
                    key={`${shown.id}/${question.id}`}
                    question={question}
                    joined={shown.joined}
                    deckId={id}
                    readAt={talk.readAt}
                    comparing={compare !== null}
                    compared={comparison.of(question)}
                    picture={
                      deck &&
                      slideDeck &&
                      slide && (
                        <SlidePicture slide={slide} deck={slideDeck} total={deck.slides.length} />
                      )
                    }
                  />
                );
              })}
            </div>
          )}
          {value && value.withoutAnswers > 0 && (
            <p data-testid={IDS.leftOut} className="text-meta text-ink-muted">
              {leftOutLine(value.withoutAnswers)}
            </p>
          )}
          {shown && (
            <p data-testid={IDS.foot} className="text-meta text-ink-muted">
              Answers are kept with the deck. SlideWorks can't delete them for good yet.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
