import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { AskMenu } from '../../quickPolls/presenter/AskMenu';
import { AskContext, useAsk, type AskButtonValue } from '../../quickPolls/useAsk';
import { useQuickPoll } from '../../quickPolls/useQuickPoll';
import { usePresenterPollKeys } from './usePresenterKeys';

// Ask the room in the presenter window (SW-619 C7): whether the menu is open, the P key on a slide with no question of
// its own, Esc, and where focus goes. Only under a PollControlLive for deckId.
export function AskRoom({
  deckId,
  asked,
  onAsk,
  covered,
  opener,
  buttonRef,
  page,
  children,
}: {
  deckId: string;
  // The menu was asked for. It is open only while a poll can be started, and is forgotten once it can't.
  asked: boolean;
  onAsk(asked: boolean): void;
  // Something is open on top of the window (the overview, the phone dialog).
  covered: boolean;
  // Where focus goes back to: the tool bar's button, or on a tablet More.
  opener: RefObject<HTMLButtonElement | null>;
  buttonRef: RefObject<HTMLButtonElement | null>;
  page: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const { control, off, close } = useQuickPoll(deckId);
  const open = asked && off === null && !covered;
  const showing = control !== null;

  useEffect(() => {
    if (asked && !open) onAsk(false);
  }, [asked, open, onAsk]);

  // One key, one owner: a slide's own poll has it (its panel listens; `off` is set here), else an open quick poll,
  // else, with no quick poll showing, the menu.
  usePresenterPollKeys(
    {
      togglePoll: control
        ? control.phase === 'open'
          ? () => void close()
          : undefined
        : open
          ? () => onAsk(false)
          : off === null
            ? () => onAsk(true)
            : undefined,
    },
    covered,
  );

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onAsk(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onAsk]);

  // Back to the button once the menu goes, unless the presenter has put focus on something else.
  const wasOpen = useRef(open);
  useEffect(() => {
    const active = document.activeElement;
    const free = active === null || active === document.body || active === page.current;
    if (wasOpen.current && !open && free) opener.current?.focus();
    wasOpen.current = open;
  }, [open, opener, page]);
  // The quick poll's panel goes with its last button, after Back to the slide: focus lost with it goes to the button.
  const wasShowing = useRef(showing);
  useEffect(() => {
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (wasShowing.current && !showing && lost) opener.current?.focus();
    wasShowing.current = showing;
  }, [showing, opener]);

  const value = useMemo<AskButtonValue>(
    () => ({ open, off, showing, buttonRef, toggle: () => onAsk(!open) }),
    [open, off, showing, buttonRef, onAsk],
  );
  return <AskContext value={value}>{children}</AskContext>;
}

// Where the menu is mounted: just above the tool bar, in a line of no height. data-under-bar keeps it below the fold
// with the bars on a half-open screen.
export function AskMenuPlace({
  deckId,
  tablet,
  onClose,
}: {
  deckId: string;
  tablet: boolean;
  onClose(): void;
}) {
  if (!useAsk()?.open) return null;
  return (
    <div data-under-bar className="relative">
      <AskMenu deckId={deckId} tablet={tablet} onClose={onClose} />
    </div>
  );
}
