// A drawing that cannot be drawn and says why: failed, with the reason in data-drawing-error, which the page shows to
// the caller as it is (C3). `label` is the picture's accessible name.
export function Refused({
  label,
  reason,
  width,
  height,
}: {
  label: string;
  reason: string;
  width: number;
  height: number;
}) {
  return (
    <figure
      aria-label={label}
      data-drawing="failed"
      data-drawing-error={reason}
      className="m-0"
      style={{ width, height }}
    />
  );
}
