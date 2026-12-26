// The short bar at the top of a sheet that comes up from the bottom. Decoration only: each sheet has its own way out.
export function SheetHandle() {
  return (
    <div
      aria-hidden
      data-sheet-handle
      className="h-1 w-9 mx-auto shrink-0 rounded-full bg-white/25"
    />
  );
}
