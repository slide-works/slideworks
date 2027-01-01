import type { PresenterView } from '../../api/types';
import type { NextPreview } from '../navigate';
import { UnliveQuizContext } from '../../quiz/slides/UnliveQuizContext';
import { stepWords } from '../../wheel/presenterView';
import type { Wheel } from '../../wheel/types';
import { WheelSourceProvider } from '../../wheel/WheelSource';
import { PresenterThumb } from '../PresenterThumb';
import { TABLET_NEXT_CLASSES } from './presenterLayout';

type Props = {
  view: PresenterView;
  preview: NextPreview;
  // Deep dives after the current slide, and whether next skips them.
  deepDivesAhead: number;
  skipDeepDives: boolean;
  // The wheel of the slide on screen, from the presentation's state.
  wheel?: Wheel | null;
  // On a tablet the layout may draw Next as one row, with a small picture beside the words.
  tablet?: boolean;
};

// What next shows: the slide's next reveal, the next slide (naming the deep dives it skips), or the end of the deck.
export function NextPanel({
  view,
  preview,
  deepDivesAhead,
  skipDeepDives,
  wheel,
  tablet = false,
}: Props) {
  const row = (part: keyof typeof TABLET_NEXT_CLASSES) => (tablet ? TABLET_NEXT_CLASSES[part] : '');
  return (
    <section
      data-testid="presenter-next"
      aria-label="Next"
      className={`grid min-w-0 content-start gap-2 ${row('section')}`}
    >
      <h2
        className={`flex items-center text-[11px] font-semibold tracking-[0.12em] text-[#94a3b8] uppercase ${row('heading')} ${row('words')}`}
      >
        Next
        <span
          data-testid="presenter-next-label"
          className="ml-auto font-mono text-xs tracking-normal text-[#e2e8f0] normal-case"
        >
          {labelOf(view, preview, wheel)}
        </span>
      </h2>
      <div className={`overflow-hidden rounded-lg bg-[#111827] ${row('picture')}`}>
        {/* Only the presenter sees it, so a quiz's question shows with its options. */}
        {preview.kind === 'end' ? (
          <p className="grid aspect-video place-content-center text-sm text-[#94a3b8]">
            End of the deck
          </p>
        ) : (
          <UnliveQuizContext value={true}>
            {/* A step is of the slide on screen, so its picture has the room's wheel; any other stands still. */}
            <WheelSourceProvider source={preview.kind === 'step' && wheel ? { wheel } : undefined}>
              <PresenterThumb
                view={view}
                slide={preview.slide}
                step={preview.kind === 'step' ? preview.step : 0}
              />
            </WheelSourceProvider>
          </UnliveQuizContext>
        )}
      </div>
      <p
        data-testid="presenter-next-note"
        className={`min-h-4 text-xs text-[#94a3b8] ${row('note')} ${row('words')}`}
      >
        {noteOf(view, preview, deepDivesAhead, skipDeepDives)}
      </p>
    </section>
  );
}

function labelOf(view: PresenterView, preview: NextPreview, wheel: Props['wheel']): string {
  switch (preview.kind) {
    case 'step':
      return stepWords(view.slides[preview.slide - 1], preview.step, wheel);
    case 'slide':
      return view.slides[preview.slide - 1]?.deepDive
        ? `slide ${preview.slide} · deep dive`
        : `slide ${preview.slide}`;
    case 'end':
      return 'end of deck';
  }
}

// The deep dives next steps over, by number and headline; otherwise how many deep dives are still ahead.
function noteOf(
  view: PresenterView,
  preview: NextPreview,
  ahead: number,
  skipping: boolean,
): string {
  if (preview.kind === 'slide' && preview.skipped.length > 0) {
    const names = preview.skipped.map((n) => {
      const headline = view.slides[n - 1]?.headline;
      return headline ? `${n}: ${headline}` : String(n);
    });
    return `Skipping deep dive${names.length > 1 ? 's' : ''} ${names.join('; ')}`;
  }
  if (ahead === 0) return '';
  return `${ahead} deep dive${ahead > 1 ? 's' : ''} ahead${skipping ? ', skipping' : ''}`;
}
