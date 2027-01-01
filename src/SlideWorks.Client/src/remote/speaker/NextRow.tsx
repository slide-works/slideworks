import type { PresenterView } from '../../api/types';
import { PresenterThumb } from '../../presentation/PresenterThumb';
import { deepDivesAhead, type NextPreview } from '../../presentation/navigate';
import { stepWords } from '../../wheel/presenterView';
import type { Wheel } from '../../wheel/types';
import { WheelSourceProvider } from '../../wheel/WheelSource';

type Props = {
  view: PresenterView;
  slide: number;
  preview: NextPreview;
  deepDives: ReadonlySet<number>;
  skipDeepDives: boolean;
  // The wheel of the slide on screen, from the presentation's state.
  wheel: Wheel | null;
};

// What Next shows, in words: a step of the slide (stepWords), "slide n", or the end of the deck.
export function nextLabel(view: PresenterView, preview: NextPreview, wheel: Wheel | null): string {
  switch (preview.kind) {
    case 'step':
      return stepWords(view.slides[preview.slide - 1], preview.step, wheel);
    case 'slide':
      return `slide ${preview.slide}`;
    case 'end':
      return 'end of the deck';
  }
}

function deepDiveNote(
  slide: number,
  preview: NextPreview,
  deepDives: ReadonlySet<number>,
  skipDeepDives: boolean,
): string | null {
  if (preview.kind === 'slide' && preview.skipped.length > 0) {
    const [first, ...rest] = preview.skipped;
    return rest.length === 0
      ? `skipping deep dive ${first}`
      : `skipping deep dives ${preview.skipped.join(', ')}`;
  }
  if (skipDeepDives) return null;
  const ahead = deepDivesAhead({ slide, step: 0 }, deepDives);
  if (ahead === 0) return null;
  return ahead === 1 ? '1 deep dive ahead' : `${ahead} deep dives ahead`;
}

// The next row: a thumbnail of what Next shows, the words for it, and the deep dives it steps over (or that lie
// ahead while they aren't skipped). A step is of the slide on screen, so its picture has the room's wheel.
export function NextRow({ view, slide, preview, deepDives, skipDeepDives, wheel }: Props) {
  const note = deepDiveNote(slide, preview, deepDives, skipDeepDives);
  return (
    <div
      data-testid="speaker-next-row"
      className="mx-4 grid grid-cols-[92px_minmax(0,1fr)] items-center gap-3"
    >
      <div className="overflow-hidden rounded-sm opacity-90">
        {preview.kind === 'end' ? (
          <div className="aspect-video w-full bg-slate-800" />
        ) : (
          <WheelSourceProvider source={preview.kind === 'step' && wheel ? { wheel } : undefined}>
            <PresenterThumb
              view={view}
              slide={preview.slide}
              step={preview.kind === 'step' ? preview.step : 0}
            />
          </WheelSourceProvider>
        )}
      </div>
      <div>
        <div className="text-[10px] font-semibold tracking-widest text-slate-400 uppercase">
          Next
        </div>
        <b data-testid="speaker-next-label" className="text-sm font-medium">
          {nextLabel(view, preview, wheel)}
        </b>
        {note && (
          <div data-testid="speaker-next-note" className="mt-0.5 text-xs text-violet-300">
            {note}
          </div>
        )}
      </div>
    </div>
  );
}
