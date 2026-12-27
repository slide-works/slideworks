import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import type { LookView } from '../api/types';
import { useFitWidth } from '../pages/deck/useFitWidth';
import { SlideRenderer, type RenderableSlide } from '../slides/SlideRenderer';
import { templateErrorCode, templatesApi } from './api';
import { cssText, markupText } from './review/sourceText';
import { BASE_PALETTE } from './editor/EditorPreview';
import { LayoutUploader } from './editor/layouts/LayoutUploader';
import { lookFromManifest } from './editor/preview/lookFromManifest';
import { gradientTextsOf, lowContrastOf } from './review/contrast';
import { overflowOf, SAFE_AREA } from './review/safeArea';
import { undrawnOf } from './review/undrawn';
import { undrawnValuesOf } from './review/undrawnValues';
import { CANVAS_WIDTH } from './review/textRuns';
import { REVIEW_TEST_IDS, reviewRenderTestId, type ReviewRender } from './review/testIds';
import { TEMPLATES_TEST_IDS } from './testIds';
import type { LayoutReviewView } from './types';
import { useTemplateDraft } from './useTemplateDraft';

const NOT_FOUND = 'This layout does not exist or is not yours to review.';
const NOT_LOADED = 'Could not load this layout.';
const CHANGED = 'This layout changed. Reload to review the new files.';

type Measure = {
  measureOverflow?: (frame: HTMLElement) => string[];
  measureContrast?: (frame: HTMLElement) => string[];
};

// What the browser found in this layout's renders: how far the maximum leaves the safe area, the
// text that did not pass contrast on light and on dark, and how many texts sit on a gradient.
// A render that was missing or not drawn is a finding too (`undrawn`): it can never read as a pass.
type Measured = {
  overflow: string[];
  light: string[];
  dark: string[];
  gradients: number;
  undrawn: string[];
  notDrawn: ReviewRender[];
};

const FRAME = '[data-testid="slide-frame"]';
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

type Loaded =
  | { kind: 'loading' }
  | { kind: 'failed'; message: string }
  | { kind: 'loaded'; review: LayoutReviewView };

// /templates/:id/layouts/:name. Keyed so Retry starts the page afresh.
export function LayoutReviewPage(measure: Measure) {
  const { id = '', name = '' } = useParams();
  const [attempt, setAttempt] = useState(0);
  return (
    <Review
      key={`${id}/${name}/${attempt}`}
      id={id}
      name={name}
      retry={() => setAttempt((count) => count + 1)}
      {...measure}
    />
  );
}

// A dark-only layout's sample is drawn dark, so it is the dark render and there is no light one.
const onLight = (review: LayoutReviewView) => review.surface !== 'dark';
const onDark = (review: LayoutReviewView) => review.surface !== 'light';

function Review({
  id,
  name,
  retry,
  measureOverflow = overflowOf,
  measureContrast = lowContrastOf,
}: { id: string; name: string; retry: () => void } & Measure) {
  const draft = useTemplateDraft(id);
  const [state, setState] = useState<Loaded>({ kind: 'loading' });
  const [measured, setMeasured] = useState<{ asset: string; found: Measured } | null>(null);
  const [approving, setApproving] = useState(false);
  const [approveError, setApproveError] = useState<string | null>(null);
  const statusHeading = useRef<HTMLHeadingElement>(null);
  const frames = useRef<Partial<Record<ReviewRender, HTMLDivElement | null>>>({});
  const [focusStatus, setFocusStatus] = useState(0);

  useEffect(() => {
    let active = true;
    templatesApi.layoutReview(id, name).then(
      (review) => active && setState({ kind: 'loaded', review }),
      (error: unknown) =>
        active &&
        setState({
          kind: 'failed',
          message: error instanceof ApiError && error.status === 404 ? NOT_FOUND : NOT_LOADED,
        }),
    );
    return () => {
      active = false;
    };
  }, [id, name]);

  const review = state.kind === 'loaded' ? state.review : null;
  const asset = review?.asset ?? null;
  const loadedDraft = draft.load.kind === 'loaded' ? draft.load.draft : null;
  const ready = review !== null && loadedDraft !== null;

  useEffect(() => {
    if (focusStatus > 0) statusHeading.current?.focus();
  }, [focusStatus]);

  // Measure once the fonts are in and the renders have painted twice.
  useEffect(() => {
    if (!ready || review === null) return;
    let active = true;
    const forAsset = review.asset;
    void (async () => {
      await document.fonts.ready;
      await nextFrame();
      await nextFrame();
      if (!active) return;
      const frameOf = (render: ReviewRender) =>
        frames.current[render]?.querySelector<HTMLElement>(FRAME) ?? null;
      const maximum = frameOf('maximum');
      const sample = frameOf('sample');
      const either = review.surface === 'either';
      const undrawn: string[] = [];
      const notDrawn: ReviewRender[] = [];
      // A render that cannot be measured is reported, and measured as nothing.
      const drawn = (frame: HTMLElement | null, what: ReviewRender): HTMLElement | null => {
        const why = undrawnOf(frame, what);
        if (why !== null) {
          undrawn.push(why);
          notDrawn.push(what);
        }
        return why === null ? frame : null;
      };
      const maximumFrame = drawn(maximum, 'maximum');
      const sampleFrame = drawn(sample, 'sample');
      const darkFrame = either ? drawn(frameOf('dark'), 'dark') : null;
      const lightFrame = onLight(review) ? sampleFrame : null;
      const nightFrame = either ? darkFrame : onDark(review) ? sampleFrame : null;
      setMeasured({
        asset: forAsset,
        found: {
          overflow: maximumFrame === null ? [] : measureOverflow(maximumFrame),
          light: lightFrame === null ? [] : measureContrast(lightFrame),
          dark: nightFrame === null ? [] : measureContrast(nightFrame),
          gradients: [sampleFrame, darkFrame].reduce(
            (total, frame) => total + (frame === null ? 0 : gradientTextsOf(frame)),
            0,
          ),
          undrawn,
          notDrawn,
        },
      });
    })();
    return () => {
      active = false;
    };
    // The measurement stands in for nothing else: it reruns when the layout's files change.
  }, [ready, asset]); // eslint-disable-line react-hooks/exhaustive-deps

  const look = useMemo<LookView | null>(
    () =>
      review === null || loadedDraft === null
        ? null
        : {
            ...lookFromManifest(loadedDraft.manifest, loadedDraft.assets, BASE_PALETTE),
            customLayouts: [review.layout],
          },
    [review, loadedDraft],
  );

  const reread = useCallback(async () => {
    try {
      const fresh = await templatesApi.layoutReview(id, name);
      setState({ kind: 'loaded', review: fresh });
      return fresh;
    } catch {
      return null;
    }
  }, [id, name]);

  async function approve(current: LayoutReviewView, found: Measured) {
    setApproving(true);
    setApproveError(null);
    try {
      await templatesApi.approveLayout(id, name, {
        asset: current.asset,
        overflow: found.overflow,
        contrast: [...found.light, ...found.dark.map((line) => `On dark: ${line}`)],
      });
    } catch (error) {
      setApproveError(
        templateErrorCode(error) === 'layout_changed'
          ? CHANGED
          : `Could not approve ${name}. Try again.`,
      );
      setApproving(false);
      return;
    }
    // Approving answers 204, so the review is read again to show the new state.
    const fresh = await reread();
    setApproving(false);
    // The approval stands but the new state could not be read back: offer Retry, as for a replacement.
    if (fresh === null) setState({ kind: 'failed', message: NOT_LOADED });
    else setFocusStatus((count) => count + 1);
  }

  if (state.kind === 'loading' || (state.kind === 'loaded' && draft.load.kind === 'loading')) {
    return (
      <section data-testid={TEMPLATES_TEST_IDS.layoutReviewPage} aria-busy="true">
        <p role="status" className="text-meta text-ink-muted">
          Loading layout…
        </p>
      </section>
    );
  }
  if (state.kind === 'failed' || draft.load.kind === 'failed' || review === null || look === null) {
    const message =
      state.kind === 'failed'
        ? state.message
        : draft.load.kind === 'failed' && draft.load.notFound
          ? NOT_FOUND
          : NOT_LOADED;
    return (
      <section data-testid={TEMPLATES_TEST_IDS.layoutReviewPage} className="grid gap-3">
        <p role="alert" data-testid={REVIEW_TEST_IDS.error} className="text-bad">
          {message}
        </p>
        {message === NOT_FOUND ? null : (
          <div>
            <button type="button" className="btn-ghost" onClick={retry}>
              Retry
            </button>
          </div>
        )}
      </section>
    );
  }

  const found = measured?.asset === review.asset ? measured.found : null;
  const reasons = found === null ? [] : reasonsOf(found);
  const blocked = found === null || reasons.length > 0;
  const canApprove = !blocked && !review.approved;
  const steps = Math.ceil(review.steps / 2);
  const either = review.surface === 'either';
  // The samples and maximums the server makes never hold an image.
  const images = Object.values(review.layout.slots).some(({ type }) => type === 'image');

  const unused = undrawnValuesOf(review.layout.slots, [review.sample, review.maximum]);

  const renders: {
    render: ReviewRender;
    title: string;
    slots: LayoutReviewView['sample'];
    step: number;
    surface?: 'dark';
    sentence: string;
  }[] = [
    {
      render: 'sample',
      title: 'Sample',
      slots: review.sample,
      step: Number.MAX_SAFE_INTEGER,
      sentence: `Sample slide in the layout ${name}, with typical content`,
    },
    ...(either
      ? [
          {
            render: 'dark' as const,
            title: 'Dark',
            slots: review.sample,
            step: Number.MAX_SAFE_INTEGER,
            surface: 'dark' as const,
            sentence: `Sample slide in the layout ${name} on the dark surface`,
          },
        ]
      : []),
    ...(review.steps > 0
      ? [
          {
            render: 'steps' as const,
            title: `After ${steps} of ${review.steps} clicks`,
            slots: { ...review.sample, reveal: 'one-by-one' },
            step: steps,
            sentence: `Sample slide in the layout ${name} after ${steps} of ${review.steps} clicks`,
          },
        ]
      : []),
    {
      render: 'maximum',
      title: images ? 'Every slot but images at its maximum' : 'Every slot at its maximum',
      slots: review.maximum,
      step: Number.MAX_SAFE_INTEGER,
      sentence: `Slide in the layout ${name} with ${images ? 'every slot but images' : 'every slot'} at its maximum, and the safe area dashed`,
    },
  ];

  const renderOf = (wanted: ReviewRender) => {
    const found = renders.find(({ render }) => render === wanted);
    if (found === undefined) return null;
    const { render, title, slots, step, surface, sentence } = found;
    return (
      <figure className="grid min-w-0 content-start gap-1">
        <figcaption className="text-meta font-semibold text-ink-muted">{title}</figcaption>
        <p className="sr-only">{sentence}</p>
        <Render
          testId={reviewRenderTestId(render)}
          register={(element) => {
            frames.current[render] = element;
          }}
          look={look}
          name={review.name}
          slots={slots}
          step={step}
          steps={review.steps}
          surface={surface}
          safeArea={render === 'maximum'}
        />
        {render === 'maximum' ? (
          <>
            <p className="text-meta text-ink-muted">
              {images ? `${SAFE_AREA_CAPTION} ${NO_IMAGES}` : SAFE_AREA_CAPTION}
            </p>
            {unused.length === 0 ? null : (
              <p className="text-meta wrap-anywhere text-ink-muted">
                {`These values are left out of the renders, so they are not checked. ${unused.join('; ')}.`}
              </p>
            )}
          </>
        ) : null}
      </figure>
    );
  };

  return (
    <section
      data-testid={TEMPLATES_TEST_IDS.layoutReviewPage}
      aria-labelledby="layout-review-name"
      className="grid grid-cols-1 gap-4"
    >
      <p className="text-meta text-ink-muted lg:hidden">
        This page is easier to use on a computer.
      </p>
      <header className="grid gap-2">
        <Link
          to={`/templates/${encodeURIComponent(id)}/edit?tab=layouts`}
          className="tap justify-self-start text-meta font-semibold text-accent underline"
        >
          Back to Custom layouts
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <h1
              id="layout-review-name"
              className="text-lg font-bold tracking-tight wrap-anywhere text-ink"
            >
              {review.name}
            </h1>
            <h2
              ref={statusHeading}
              tabIndex={-1}
              data-testid={REVIEW_TEST_IDS.status}
              className={`pill ${review.approved ? 'pill-ok' : 'pill-warn'}`}
            >
              {review.approved ? 'Approved' : 'Needs review'}
            </h2>
          </div>
          <div className="flex flex-wrap items-start justify-end gap-3">
            {loadedDraft === null ? null : (
              <LayoutUploader
                draft={loadedDraft}
                change={draft.change}
                replacing={name}
                onAccepted={() => {
                  void reread().then((fresh) => {
                    // The new files could not be read back: measuring them needs the review, so offer Retry.
                    if (fresh === null) setState({ kind: 'failed', message: NOT_LOADED });
                    else setFocusStatus((count) => count + 1);
                  });
                }}
              />
            )}
            <button
              type="button"
              data-testid={REVIEW_TEST_IDS.approve}
              className="btn-primary"
              aria-label={`Approve layout ${name}`}
              aria-describedby={REVIEW_TEST_IDS.approveReason}
              aria-busy={approving}
              disabled={!canApprove}
              aria-disabled={approving || undefined}
              onClick={() => found !== null && !approving && void approve(review, found)}
            >
              Approve layout
            </button>
          </div>
        </div>
      </header>

      <div id={REVIEW_TEST_IDS.approveReason} data-testid={REVIEW_TEST_IDS.approveReason}>
        {review.approved ? null : found === null ? (
          <p className="text-meta text-ink-muted">Measuring the layout…</p>
        ) : (
          <Reasons found={found} />
        )}
        {approveError === null ? null : (
          <p role="alert" className="text-meta text-bad">
            {approveError}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <div className="grid min-w-0 grid-cols-1 gap-3">
          {renderOf('sample')}
          {either || review.steps > 0 ? (
            <div
              className={`grid grid-cols-1 gap-3 ${either && review.steps > 0 ? 'sm:grid-cols-2' : ''}`}
            >
              {renderOf('dark')}
              {renderOf('steps')}
            </div>
          ) : null}
          {renderOf('maximum')}
          <Checks found={found} review={review} ready={canApprove} />
        </div>
        {/* The layout as it was checked and will run: the uploaded text is never sent. */}
        <div className="grid min-w-0 grid-cols-1 gap-3 lg:order-first">
          <p className="text-meta text-ink-muted">
            This is the layout as SlideWorks checked it and will run it, not the files you uploaded.
          </p>
          <Text title="Slots" text={slotsText(review)} />
          <Text title="Markup" text={markupText(review.layout.tree)} />
          <Text title="CSS" text={cssText(review.layout.css)} />
        </div>
      </div>
    </section>
  );
}

const SAFE_AREA_CAPTION = `The dashed box is the safe area (x ${SAFE_AREA.left}–${SAFE_AREA.right}, y ${SAFE_AREA.top}–${SAFE_AREA.bottom}). Any part of the layout outside it in this render blocks approval.`;
const NO_IMAGES = 'Images are left out of the renders, so they are not checked.';

// The list that shows one item per click: the one the tree repeats with a step of 0.
function stepList(nodes: LayoutReviewView['layout']['tree']['root']): string | undefined {
  for (const node of nodes) {
    const found = node.step === 0 ? node.each : stepList(node.children);
    if (found !== undefined) return found;
  }
  return undefined;
}

// What the layout's slots.json says, the description agents read included, as plain text.
const slotsText = ({ name, description, surface, layout }: LayoutReviewView) =>
  JSON.stringify(
    { name, description, surface, steps: stepList(layout.tree.root), slots: layout.slots },
    null,
    2,
  );

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

function reasonsOf(found: Measured): string[] {
  const contrast = found.light.length + found.dark.length;
  return [
    ...(found.undrawn.length === 0
      ? []
      : [
          `${found.undrawn.length} ${plural(found.undrawn.length, 'render was', 'renders were')} not measured`,
        ]),
    ...(found.overflow.length === 0
      ? []
      : [
          `${found.overflow.length} ${plural(found.overflow.length, 'item leaves', 'items leave')} the safe area`,
        ]),
    ...(contrast === 0
      ? []
      : [`${contrast} ${plural(contrast, 'text', 'texts')} did not pass the contrast check`]),
  ];
}

function Reasons({ found }: { found: Measured }) {
  const reasons = reasonsOf(found);
  if (reasons.length === 0) return null;
  const lists: [string, string[]][] = [
    ['Not measured', found.undrawn],
    ['Outside the safe area', found.overflow],
    ['Contrast not passed on light', found.light],
    ['Contrast not passed on dark', found.dark],
  ];
  const sentence = `${reasons.join('. ')}. Approve is off until they are fixed.`;
  const full = lists.map(([title, items]) =>
    items.length === 0 ? null : (
      <div key={title}>
        <h3 className="text-meta font-semibold text-ink-muted">{title}</h3>
        <ul className="grid gap-0.5">
          {items.map((item, index) => (
            <li key={index} className="text-meta wrap-anywhere text-ink">
              {cssText(item)}
            </li>
          ))}
        </ul>
      </div>
    ),
  );
  const things = lists.reduce((sum, [, items]) => sum + items.length, 0);
  // A long list would push the slides off the screen: one line that opens it.
  if (things <= 3)
    return (
      <div className="grid gap-1">
        <p className="text-meta text-bad">{sentence}</p>
        {full}
      </div>
    );
  return (
    <>
      {/* Approve is described by this whole block, and a closed list is not read. */}
      <p className="sr-only">{sentence}</p>
      <details>
        <summary className="cursor-pointer text-meta text-bad pointer-coarse:min-h-11 pointer-coarse:py-3">
          {things} things to fix before you can approve
        </summary>
        <div className="grid gap-1">{full}</div>
      </details>
    </>
  );
}

type Row = { check: string; label: string; state: 'pass' | 'fail' | 'todo'; detail?: string };

const MARK = {
  pass: { glyph: '✓', tone: 'text-ok', words: 'Passed' },
  fail: { glyph: '✗', tone: 'text-bad', words: 'Failed' },
  todo: { glyph: '!', tone: 'text-warn', words: 'Not yet' },
};

function Checks({
  found,
  review,
  ready,
}: {
  found: Measured | null;
  review: LayoutReviewView;
  ready: boolean;
}) {
  const { approved, surface } = review;
  // A check passes only when its render was drawn and measured.
  const measured = (render: ReviewRender, failing: string[] | undefined) => {
    if (found === null) return { state: 'todo' as const };
    if (found.notDrawn.includes(render)) {
      return { state: 'todo' as const, detail: 'Not measured: the render was not drawn.' };
    }
    return { state: failing?.length ? ('fail' as const) : ('pass' as const) };
  };
  const rows: Row[] = [
    { check: 'tags', label: 'Markup uses allowed tags only', state: 'pass' },
    { check: 'tokens', label: 'Every colour and font is a token', state: 'pass' },
    {
      check: 'slots',
      label: 'Every slot the markup names is declared, and every top-level slot is used',
      state: 'pass',
    },
    {
      check: 'drawn',
      label:
        surface === 'either'
          ? 'Sample, dark and maximum renders are drawn'
          : 'Sample and maximum renders are drawn',
      state: found === null ? 'todo' : found.undrawn.length === 0 ? 'pass' : 'fail',
    },
    {
      check: 'safe-area',
      label: 'Stays inside the safe area with text and lists at their maximum',
      ...measured('maximum', found?.overflow),
    },
    ...(onLight(review)
      ? [
          {
            check: 'contrast-light',
            label: 'The sample passes contrast on light',
            ...measured('sample', found?.light),
          },
        ]
      : []),
    ...(onDark(review)
      ? [
          {
            check: 'contrast-dark',
            label: 'The sample passes contrast on dark',
            ...measured(surface === 'either' ? 'dark' : 'sample', found?.dark),
          },
        ]
      : []),
    approved
      ? { check: 'approval', label: 'Approved', state: 'pass' }
      : {
          check: 'approval',
          label: 'Not approved yet',
          state: 'todo',
          detail: ready ? 'Look at the renders, then approve.' : undefined,
        },
  ];
  return (
    <div className="panel grid gap-2 p-4">
      <h2 className="text-sm font-semibold text-ink">Layout checks</h2>
      <ul data-testid={REVIEW_TEST_IDS.checks} className="grid divide-y divide-edge">
        {rows.map(({ check, label, state, detail }) => (
          <li key={check} data-check={check} className="flex gap-3 py-1.5 text-meta text-ink">
            <span aria-hidden className={`w-4 shrink-0 font-bold ${MARK[state].tone}`}>
              {MARK[state].glyph}
            </span>
            <span className="grid min-w-0">
              <span>
                <span>{label}</span>
                <span className="sr-only">{`: ${MARK[state].words}`}</span>
              </span>
              {detail === undefined ? null : <span className="text-ink-muted">{detail}</span>}
            </span>
          </li>
        ))}
      </ul>
      {found === null || found.gradients === 0 ? null : (
        <p data-testid={REVIEW_TEST_IDS.gradientNote} className="text-meta text-ink-muted">
          {`${found.gradients} ${plural(found.gradients, 'text sits', 'texts sit')} on a gradient; look at ${plural(found.gradients, 'it', 'them')}`}
        </p>
      )}
    </div>
  );
}

function Text({ title, text }: { title: string; text: string }) {
  return (
    <div className="grid min-w-0 gap-1">
      <h2 className="text-meta font-semibold text-ink-muted">{title}</h2>
      <pre
        tabIndex={0}
        role="region"
        aria-label={title}
        className="max-h-80 overflow-auto rounded-md border border-edge bg-panel p-2 text-meta wrap-anywhere whitespace-pre-wrap text-ink"
      >
        {text}
      </pre>
    </div>
  );
}

// One slide of the layout, picture only (hidden from assistive tech and inert), scaled to the
// column. The layout is drawn by SlideRenderer from the look that holds it.
function Render({
  testId,
  register,
  look,
  name,
  slots,
  step,
  steps,
  surface,
  safeArea,
}: {
  testId: string;
  register: (element: HTMLDivElement | null) => void;
  look: LookView;
  name: string;
  slots: LayoutReviewView['sample'];
  step: number;
  steps: number;
  surface?: 'dark';
  safeArea: boolean;
}): ReactNode {
  const { ref, scale } = useFitWidth<HTMLDivElement>(CANVAS_WIDTH);
  const slide = {
    number: 1,
    layout: name,
    part: null,
    deepDive: false,
    surface: surface ?? null,
    steps,
    slots,
  } as unknown as RenderableSlide;
  return (
    <div
      ref={(element) => {
        ref.current = element;
        register(element);
      }}
      data-testid={testId}
      className="relative aspect-video overflow-hidden rounded-md border border-edge bg-panel"
    >
      <div
        aria-hidden
        inert
        className="pointer-events-none absolute top-0 left-0 origin-top-left"
        style={{ transform: `scale(${scale})`, visibility: scale > 0 ? 'visible' : 'hidden' }}
      >
        <SlideRenderer
          slide={slide}
          deck={{ title: '', author: null, parts: [], look, deepDives: [] }}
          total={1}
          step={step}
          still
        />
        {safeArea ? (
          <div
            data-testid={REVIEW_TEST_IDS.safeAreaBox}
            className="absolute border-4 border-dashed border-bad"
            style={{
              left: SAFE_AREA.left,
              top: SAFE_AREA.top,
              width: SAFE_AREA.right - SAFE_AREA.left,
              height: SAFE_AREA.bottom - SAFE_AREA.top,
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
