import { UnsavedBar } from '../UnsavedBar';

// Component tests only: a long form with the bar rendered above it, so the room under the last field cannot come from
// where the bar sits in the page.
export function BarHarness({ show = true, tone }: { show?: boolean; tone?: 'plain' | 'bad' }) {
  return (
    <form className="grid grid-cols-1 gap-3 p-4">
      <UnsavedBar show={show} tone={tone} text="Unsaved changes">
        <button type="button" className="btn-primary">
          Save
        </button>
      </UnsavedBar>
      {Array.from({ length: 30 }, (_, i) => (
        <input key={i} className="field" aria-label={`Field ${i + 1}`} />
      ))}
    </form>
  );
}
