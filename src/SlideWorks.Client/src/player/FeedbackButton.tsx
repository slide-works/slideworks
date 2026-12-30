type Props = {
  // The open threads on the slide showing. None shows no number.
  count: number;
  open: boolean;
  panelId: string;
  onToggle(): void;
};

// Opens and closes the feedback panel (SW-2070 D2), at the end of the control bar. It is light in the dark bar, as the
// panel is: feedback is no part of the presentation. On a phone the bar's one row is full, so it takes a row of its own.
export function FeedbackButton({ count, open, panelId, onToggle }: Props) {
  return (
    <button
      type="button"
      data-testid="player-feedback-button"
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      onClick={onToggle}
      className="flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-accent-soft px-3 font-semibold text-accent-dark hover:bg-panel focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#93a8ff] aria-expanded:bg-panel max-md:h-12 max-[30rem]:h-11 max-[30rem]:w-full sideways:h-12 print:hidden"
    >
      <svg
        viewBox="0 0 24 24"
        className="size-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M4 5h16v11H10l-4 4v-4H4z" />
      </svg>
      Feedback
      {count > 0 && <span data-testid="player-feedback-count">{count}</span>}
    </button>
  );
}
