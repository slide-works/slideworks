import { createContext, useContext, useState, type ReactNode } from 'react';

// The strips of the phone remote (polls, open responses, questions) fold to one line each, so the speaker's notes stay
// on screen (C5). `strip-fold` marks a strip that folds; StripRow gives any other child the whole width.

// The look of a strip's button while another phone has control: dashed, unfilled and grey, unlike the faded look of a
// call in flight.
export const OFF_LOOK =
  'disabled:border-dashed disabled:border-white/30 disabled:bg-transparent disabled:text-slate-400';

// Whether the row is off: another phone holds control.
const RowOff = createContext(false);

// The choice lasts as long as the component that calls this. `forceOpen` (an action the speaker took was refused) opens
// the strip when it turns true, and the speaker may fold it again. In a row that is off it opens nothing: its fold
// button could not fold it again.
export function useStripFold({ forceOpen }: { forceOpen: boolean }) {
  const off = useContext(RowOff);
  const [fold, setFold] = useState({ open: forceOpen && !off, forced: forceOpen });
  if (fold.forced !== forceOpen)
    setFold({ open: fold.open || (forceOpen && !off), forced: forceOpen });
  return {
    open: fold.open,
    toggle: () => setFold((now) => ({ ...now, open: !now.open })),
    // Folded strips share a row when both fit; an open one takes a row of its own. In rem, so large text stacks them.
    rootClass: fold.open
      ? 'strip-fold min-w-0 basis-full'
      : 'strip-fold min-w-0 grow basis-[8.5rem]',
  };
}

// The strip's one line. It draws no box of its own: the strip's root does, with no padding around this line.
export function StripFoldButton({
  testId,
  label,
  open,
  onToggle,
  children,
}: {
  testId: string;
  // What a screen reader hears: the strip's state in words.
  label: string;
  open: boolean;
  onToggle(): void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      aria-expanded={open}
      onClick={onToggle}
      className="flex min-h-11 w-full items-center gap-1.5 rounded-xl px-2 text-left text-xs leading-[1.15] font-semibold text-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-300 disabled:text-slate-400 disabled:outline-1 disabled:-outline-offset-1 disabled:outline-white/30 disabled:outline-dashed"
    >
      <span className="min-w-0 flex-1 wrap-anywhere">{children}</span>
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        className={`size-3.5 shrink-0 text-slate-400 ${open ? 'rotate-180' : ''}`}
      >
        <path d="M6 9l6 6 6-6" />
      </svg>
    </button>
  );
}

// The row the strips sit in. `disabled` (another phone holds control) disables every button inside, the fold buttons
// too. With no strip on the slide it takes no room.
export function StripRow({ disabled, children }: { disabled: boolean; children: ReactNode }) {
  return (
    // TODO: the overrides for a child without `strip-fold` go once every strip folds and sets no margins of its own.
    <fieldset
      disabled={disabled}
      className="mx-4 mt-3 flex min-w-0 flex-wrap gap-2 border-0 p-0 empty:hidden [@media(max-height:600px)]:mt-1 [&>:not(.strip-fold)]:mx-0 [&>:not(.strip-fold)]:mt-0 [&>:not(.strip-fold)]:w-full"
    >
      <RowOff value={disabled}>{children}</RowOff>
    </fieldset>
  );
}
