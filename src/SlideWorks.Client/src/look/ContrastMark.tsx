// A tick or a cross before a contrast result, so it is not told by colour alone. A drawing, so it adds no words.
export function ContrastMark({ pass }: { pass: boolean }) {
  return (
    <svg
      aria-hidden
      data-testid="contrast-mark"
      data-pass={pass}
      viewBox="0 0 16 16"
      className="mr-1 inline size-3.5 align-[-2px]"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
    >
      <path d={pass ? 'M2.5 8.5l3.5 3.5 7.5-8' : 'M4 4l8 8M12 4l-8 8'} />
    </svg>
  );
}
