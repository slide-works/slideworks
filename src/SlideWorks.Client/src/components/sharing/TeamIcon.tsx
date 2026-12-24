// A team's square mark, where a person has a round avatar. muted: the team gives nobody access.
export function TeamIcon({ muted = false }: { muted?: boolean }) {
  return (
    <span
      aria-hidden
      className={`grid h-7 w-7 shrink-0 place-items-center rounded-[7px] ${muted ? 'bg-panel-2 text-ink-muted' : 'bg-accent-soft text-accent-dark'}`}
    >
      <svg viewBox="0 0 18 18" className="size-[17px]" fill="currentColor">
        <circle cx="6.5" cy="6" r="2.6" />
        <path d="M1.5 14.5c0-3 2.2-4.8 5-4.8s5 1.8 5 4.8z" />
        <circle cx="12.7" cy="6.6" r="2" opacity=".6" />
        <path
          d="M12.9 9.9c2.2 0 3.7 1.5 3.7 4.1h-3.5c-.1-1.6-.6-2.9-1.5-3.9.4-.1.8-.2 1.3-.2z"
          opacity=".6"
        />
      </svg>
    </span>
  );
}
