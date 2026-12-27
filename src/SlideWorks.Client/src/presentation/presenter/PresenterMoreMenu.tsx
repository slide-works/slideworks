import { useLayoutEffect, useRef, type ReactNode } from 'react';
import type { PresenterView } from '../../api/types';
import { formatClock, formatElapsed } from '../format';
import { TalkLength } from '../TalkLength';
import type { PresentationState, TimerCommand } from '../types';
import type { TopBarTablet } from './PresenterTopBar';

type Props = {
  view: PresenterView;
  state: PresentationState;
  clockMinutes: number;
  onTimer(cmd: TimerCommand): void;
  tablet: Omit<TopBarTablet, 'moreRef'>;
  // The live session's parts, as the top bar is given them.
  liveControls?: ReactNode;
  captionsChip?: ReactNode;
  readingIn?: ReactNode;
  // A chip per connected audience window and phone.
  devices: ReactNode;
  onClose(): void;
};

const BUTTON =
  'min-h-11 rounded-md bg-white/10 px-3 text-left text-[13px] font-medium hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-[#8ea5ff] aria-pressed:bg-[#8ea5ff]/20 aria-pressed:ring-1 aria-pressed:ring-[#8ea5ff]/60';
const ROW = 'flex flex-wrap items-center gap-2 empty:hidden';

// The presenter window's More panel on a tablet: everything the one-row top bar leaves out. A modal dialog, so the page
// behind is inert and the talk's keys are off; Esc, Close or a tap beside it closes it.
export function PresenterMoreMenu({
  view,
  state,
  clockMinutes,
  onTimer,
  tablet,
  liveControls,
  captionsChip,
  readingIn,
  devices,
  onClose,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  // Whether the press began on the backdrop: one that began in the panel and ended beside it doesn't close it.
  const pressedBeside = useRef(false);

  useLayoutEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.showModal();
    return () => {
      if (dialog?.open) dialog.close();
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  const length = state.talkMinutes === null ? null : formatElapsed(state.talkMinutes * 60 * 1000);

  return (
    <dialog
      ref={ref}
      data-testid="presenter-more-panel"
      aria-label="More"
      className="fixed top-14 right-2 bottom-auto left-auto m-0 max-h-[calc(100dvh-4rem)] w-[min(20rem,calc(100%-1rem))] overflow-y-auto rounded-xl border border-gray-800 bg-[#111827] p-0 text-[13px] text-slate-100 backdrop:bg-black/50"
      onPointerDown={(event) => {
        pressedBeside.current = event.target === event.currentTarget;
      }}
      // The backdrop's clicks are the dialog's own: everything in the panel is inside the box below. The panel closes on
      // the click, the last thing a tap sends, so nothing of the tap reaches what is behind.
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
      <div className="grid grid-cols-1 gap-3 p-3">
        <div className={ROW}>{liveControls}</div>
        <div className={ROW}>
          {readingIn}
          {captionsChip}
        </div>
        <button
          type="button"
          data-testid="presenter-tool-notes"
          aria-pressed={tablet.notesShown}
          className={BUTTON}
          onClick={tablet.onNotes}
        >
          Notes
        </button>
        <button
          type="button"
          data-testid="presenter-tool-phone"
          data-connected={tablet.phonesConnected > 0}
          className={BUTTON}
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
          <button
            type="button"
            data-testid="presenter-more-audience"
            className={BUTTON}
            onClick={() => {
              onClose();
              tablet.onAudience();
            }}
          >
            {tablet.audience === 'closed'
              ? 'Reopen the audience window'
              : 'Open the audience window'}
          </button>
        )}
        <div className={ROW}>
          <span className="text-slate-400">Talk length</span>
          <TalkLength
            deckId={view.id}
            minutes={state.talkMinutes}
            text={length ?? 'Set length'}
            name={length ? `Change the talk length, ${length}` : 'Set length of the talk'}
            className={`${BUTTON} font-mono`}
          />
          <button
            type="button"
            data-testid="presenter-timer-reset"
            className={BUTTON}
            onClick={() => onTimer('reset')}
          >
            Reset timer
          </button>
        </div>
        <div className="text-slate-400">
          Clock{' '}
          <b data-testid="presenter-clock" className="font-mono font-medium text-slate-200">
            {formatClock(clockMinutes)}
          </b>
        </div>
        <div className={ROW}>{devices}</div>
        <button
          type="button"
          data-testid="presenter-more-close"
          className={BUTTON}
          onClick={onClose}
        >
          Close
        </button>
      </div>
    </dialog>
  );
}
