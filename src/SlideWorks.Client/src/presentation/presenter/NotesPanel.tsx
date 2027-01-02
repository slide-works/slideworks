import { NotesText } from '../NotesText';
import { useNotesPlace, type NotesSlide } from '../notesPlace';

type Props = {
  notes: string | null;
  // The notes' font size in pixels, and the A− and A+ buttons that change it.
  size: number;
  onSmaller(): void;
  onLarger(): void;
  // On a tablet the notes fill the room left for them, however little, and scroll inside their own box.
  tablet?: boolean;
  // Which slide's notes these are, so that the place in them can be kept.
  place?: NotesSlide;
};

// The current slide's speaker notes, with A− and A+ to change their size.
export function NotesPanel({ notes, size, onSmaller, onLarger, tablet = false, place }: Props) {
  const box = useNotesPlace<HTMLDivElement>(place, notes, size);
  return (
    // Under a hand-out card in the mouse window (data-hand-out) the notes shrink to the room that is left.
    <section
      data-testid="presenter-notes"
      aria-label="Notes"
      className={`flex min-w-0 grow flex-col gap-2 ${tablet ? 'min-h-0' : 'lg:in-data-hand-out:min-h-0'}`}
    >
      <h2 className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.12em] text-[#94a3b8] uppercase">
        Notes
        <button
          type="button"
          data-testid="presenter-notes-smaller"
          aria-label="Smaller notes"
          title="Smaller notes"
          className="tap ml-auto grid h-6 w-7 place-items-center rounded-md bg-white/10 text-[11px] tracking-normal text-[#e2e8f0] hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-[#8ea5ff]"
          onClick={onSmaller}
        >
          A−
        </button>
        <button
          type="button"
          data-testid="presenter-notes-larger"
          aria-label="Larger notes"
          title="Larger notes"
          className="tap grid h-6 w-7 place-items-center rounded-md bg-white/10 text-[13px] tracking-normal text-[#e2e8f0] hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-[#8ea5ff]"
          onClick={onLarger}
        >
          A+
        </button>
      </h2>
      <div
        ref={box}
        data-testid="presenter-notes-body"
        className={`grid ${tablet ? 'min-h-0 basis-0' : 'max-h-[50vh] min-h-36 lg:in-data-hand-out:min-h-0 lg:in-data-hand-out:basis-0'} grow grid-cols-1 content-start gap-2 overflow-auto wrap-anywhere rounded-lg border border-[#1f2937] bg-[#111827] px-4 py-3 leading-normal`}
        style={{ fontSize: `${size}px` }}
      >
        {notes ? (
          <NotesText text={notes} />
        ) : (
          <p className="text-[#64748b] italic">No notes for this slide.</p>
        )}
      </div>
    </section>
  );
}
