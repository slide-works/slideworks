// The classes the name box and the notices share, as the design draws the card.
export const KICKER =
  'self-start rounded-[4px] bg-[#eef2ff] px-1.5 py-0.5 text-[0.625rem] font-bold tracking-[.08em] text-[#3730a3] uppercase';
export const HEADING = 'font-head text-[1.0625rem] leading-snug font-bold';
export const HINT = 'text-xs text-(--sw-muted)';
export const REFUSAL =
  'rounded-lg bg-(--sw-bad-soft) px-2.5 py-2 text-xs text-(--sw-bad-ink) forced-colors:border';
const FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-dark)';
export const PRIMARY = `min-h-11 rounded-xl bg-(--sw-accent) px-3 py-2 text-[0.9375rem] font-bold text-(--sw-on-accent) aria-disabled:cursor-default aria-disabled:bg-(--sw-grid) aria-disabled:text-(--sw-muted) forced-colors:border ${FOCUS}`;
export const GHOST = `min-h-11 rounded-xl border-[1.5px] border-(--sw-grid) bg-(--sw-paper) px-3 py-2 text-[0.84375rem] font-bold ${FOCUS}`;
export const LINK = `min-h-11 self-start text-left text-[0.8125rem] font-semibold text-(--sw-accent-dark) underline ${FOCUS}`;
export const BOX = `min-h-[2.875rem] w-full min-w-0 rounded-[10px] border-[1.5px] border-(--sw-accent) bg-white px-3 text-base font-semibold text-[#0f172a] aria-invalid:border-(--sw-bad-ink) ${FOCUS}`;
// Inside a line of words: a thumb's height without making the line taller.
export const INLINE_LINK = `-my-3 inline-flex min-h-11 items-center align-middle font-semibold text-(--sw-accent-dark) underline ${FOCUS}`;
