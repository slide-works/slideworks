import { useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import type { PresenterView } from '../../api/types';
import { QUICK_POLL_TEST_IDS } from '../../quickPolls/testIds';
import { useAsk } from '../../quickPolls/useAsk';
import { formatClock, formatElapsed } from '../format';
import { TalkLength } from '../TalkLength';
import type { PresentationState, TimerCommand } from '../types';
import { MIRRORED_NOTES_WARNING } from './mirrorWarning';
import { usePresenterTablet } from './presenterLayout';
import type { TopBarTablet } from './PresenterTopBar';

type Props = {
  view: PresenterView;
  state: PresentationState;
  clockMinutes: number;
  onTimer(cmd: TimerCommand): void;
  tablet: Omit<TopBarTablet, 'moreRef'>;
  // The live session's parts, as the top bar is given them.
  readingIn?: ReactNode;
  liveControls?: ReactNode;
  liveError?: ReactNode;
  onClose(): void;
  // The More button, which the panel opens above on a half-open screen.
  button: RefObject<HTMLButtonElement | null>;
};

// Under the top bar; half open, between the fold and the More button, which is near the bottom then.
const UNDER_BAR = 'top-14 bottom-auto max-h-[calc(100dvh-3.5rem-72px)]';
const ABOVE_BUTTON =
  'top-auto bottom-(--more-bottom) max-h-[calc(100dvh-var(--fold-lower)-var(--more-bottom)-8px)]';
// Less room than this above the button, as with large text sideways, and the panel runs down over the bars instead.
const LEAST_HEIGHT = 200;

const BUTTON =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md bg-white/10 px-3 font-semibold hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-[#8ea5ff]';
const ROW_BUTTON = `${BUTTON} w-full justify-between! gap-3 text-left`;
const SECTION = 'grid grid-cols-1 gap-2 empty:hidden';

// The presenter window's More panel on a tablet: everything the one-row top bar leaves out. A modal dialog, so the page
// behind is inert and the talk's keys are off; Esc, Close or a tap beside it closes it. It sits between the two bars
// (under the top one's h-14, which grows with the text), or above its button in the lower half of a half-open screen
// (over the bars where that leaves too little room), and scrolls inside itself; its name, Close and a live error stay at its top.
export function PresenterMoreMenu({
  view,
  state,
  clockMinutes,
  onTimer,
  tablet,
  readingIn,
  liveControls,
  liveError,
  onClose,
  button,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  // Whether the press began on the backdrop: one that began in the panel and ended beside it doesn't close it.
  const pressedBeside = useRef(false);
  const audienceHint = useId();
  const ask = useAsk();
  const askReason = useId();
  const halfOpen = usePresenterTablet() === 'halfOpen';

  useLayoutEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    return () => {
      if (dialog?.open) dialog.close();
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  useLayoutEffect(() => {
    if (!halfOpen) return;
    const place = () => {
      const top = button.current!.getBoundingClientRect().top;
      const dialog = ref.current!;
      dialog.style.setProperty('--more-bottom', `${window.innerHeight - top + 4}px`);
      if (parseFloat(getComputedStyle(dialog).maxHeight) < LEAST_HEIGHT)
        dialog.style.setProperty('--more-bottom', '8px');
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [halfOpen, button]);

  const length = state.talkMinutes === null ? null : formatElapsed(state.talkMinutes * 60 * 1000);
  const devices = state.connected.filter((c) => c.role === 'audience' || c.role === 'phone');

  return (
    <dialog
      ref={ref}
      data-testid="presenter-more-panel"
      aria-label="More controls"
      className={`fixed ${halfOpen ? ABOVE_BUTTON : UNDER_BAR} right-2 left-auto m-0 w-[min(20rem,calc(100%-1rem))] overflow-y-auto overscroll-contain rounded-xl border border-gray-800 bg-[#111827] p-0 text-[0.8125rem] text-slate-100 backdrop:bg-black/50`}
      onPointerDown={(event) => {
        pressedBeside.current = event.target === event.currentTarget;
      }}
      // The backdrop's clicks are the dialog's own: everything in the panel is inside the boxes below. The panel closes
      // on the click, the last thing a tap sends, so nothing of the tap reaches what is behind.
      onClick={(event) => {
        if (event.target === event.currentTarget && pressedBeside.current) onClose();
      }}
      // Esc. A dialog opened from the panel sends its own here too.
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        onClose();
      }}
    >
      <div className="sticky top-0 z-10 grid grid-cols-1 gap-2 border-b border-gray-800 bg-[#111827] px-3 py-2">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">More controls</h2>
          <button
            type="button"
            data-testid="presenter-more-close"
            // 44 px however large the text is, to leave the room to what scrolls under it.
            className={`${BUTTON} min-h-[44px]! min-w-[44px]!`}
            onClick={onClose}
          >
            Close
          </button>
        </div>
        {liveError}
      </div>
      <div className="grid grid-cols-1 gap-3 p-3">
        <div className="text-slate-400">
          Time of day{' '}
          <b data-testid="presenter-clock" className="font-mono font-medium text-slate-200">
            {formatClock(clockMinutes)}
          </b>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="presenter-timer-reset"
            className={BUTTON}
            onClick={() => onTimer('reset')}
          >
            Reset timer
          </button>
          <span className="ml-auto text-slate-400">Talk length</span>
          <TalkLength
            deckId={view.id}
            minutes={state.talkMinutes}
            text={length ?? 'Set length'}
            name={length ? `Change the talk length, ${length}` : 'Set length of the talk'}
            className={`${BUTTON} font-mono`}
          />
        </div>
        <div className={SECTION}>{readingIn}</div>
        <div className={SECTION}>{liveControls}</div>
        {ask && (
          <div className="grid grid-cols-1 gap-1">
            <button
              type="button"
              data-testid={QUICK_POLL_TEST_IDS.presenterAsk}
              aria-disabled={ask.off !== null || undefined}
              aria-describedby={ask.off === null ? undefined : askReason}
              className={`${ROW_BUTTON} aria-disabled:opacity-50`}
              onClick={() => {
                if (ask.off !== null) return;
                onClose();
                ask.toggle();
              }}
            >
              Ask the room
            </button>
            {ask.off !== null && (
              <p
                id={askReason}
                data-testid={QUICK_POLL_TEST_IDS.presenterAskReason}
                className="text-[0.75rem] text-slate-400"
              >
                {ask.off}
              </p>
            )}
          </div>
        )}
        <button
          type="button"
          data-testid="presenter-tool-notes"
          aria-pressed={tablet.notesShown}
          className={`${ROW_BUTTON} aria-pressed:bg-[#8ea5ff]/20 aria-pressed:ring-1 aria-pressed:ring-[#8ea5ff]/60`}
          onClick={tablet.onNotes}
        >
          Notes
          <span aria-hidden className="font-normal text-slate-300">
            {tablet.notesShown ? 'On' : 'Off'}
          </span>
        </button>
        <button
          type="button"
          data-testid="presenter-tool-phone"
          data-connected={tablet.phonesConnected > 0}
          className={ROW_BUTTON}
          onClick={() => {
            onClose();
            tablet.onPhone();
          }}
        >
          {tablet.phonesConnected > 0
            ? `Phone connected${tablet.phonesConnected > 1 ? ` (${tablet.phonesConnected})` : ''}`
            : 'Use your phone as a remote'}
        </button>
        {tablet.audience !== 'open' && (
          <div className="grid grid-cols-1 gap-1">
            <button
              type="button"
              data-testid="presenter-more-audience"
              aria-describedby={audienceHint}
              className={ROW_BUTTON}
              onClick={() => {
                onClose();
                tablet.onAudience();
              }}
            >
              {tablet.audience === 'closed'
                ? 'Reopen the audience window'
                : 'Open the audience window'}
            </button>
            <p id={audienceHint} className="text-[0.75rem] text-slate-400">
              Opens in a new tab. Switch tabs to come back to your notes.
            </p>
          </div>
        )}
        {/* This window can be up without the Present menu having said it: by P, or by unfolding the tablet. */}
        <p className="text-[0.75rem] text-slate-400">{MIRRORED_NOTES_WARNING}</p>
        <ul className="grid grid-cols-1 gap-1 text-[0.75rem] text-slate-400">
          {!devices.some((c) => c.role === 'audience') && (
            <li data-testid="presenter-no-audience">No audience window</li>
          )}
          {devices.map((c) => (
            <li
              key={c.clientId}
              data-testid="presenter-chip"
              data-role={c.role}
              className="wrap-anywhere"
            >
              {c.role === 'audience' ? 'Audience' : 'Phone'}{' '}
              <b className="font-medium text-slate-200">{c.label}</b>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
