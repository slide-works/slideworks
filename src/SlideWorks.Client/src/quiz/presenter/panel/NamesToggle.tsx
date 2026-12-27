import { useId, useState, type ComponentProps } from 'react';
import { NamesList } from './NamesList';

// "Names (38)", which shows and hides the names on every step but start.
export function NamesToggle({
  toggleTestId,
  ...list
}: ComponentProps<typeof NamesList> & { toggleTestId: string }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <div className="grid min-w-0 gap-2">
      <button
        type="button"
        data-testid={toggleTestId}
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        className="min-h-8 justify-self-start rounded-md text-xs font-semibold text-[#94a3b8] underline focus-visible:outline-2 focus-visible:outline-indigo-300"
        onClick={() => setOpen((was) => !was)}
      >
        Names ({list.count})
      </button>
      {open && (
        <div id={panel}>
          <NamesList {...list} />
        </div>
      )}
    </div>
  );
}
