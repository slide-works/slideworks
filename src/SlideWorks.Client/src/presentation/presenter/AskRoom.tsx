import { useEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { AskMenu } from '../../quickPolls/presenter/AskMenu';
import { AskContext, useAsk, type AskButtonValue } from '../../quickPolls/useAsk';
import { useQuickPoll } from '../../quickPolls/useQuickPoll';
import { usePresenterPollKeys } from './usePresenterKeys';

// Ask the room in the presenter window (SW-619 C7): whether the menu is open, the P key on a slide with no question of
// its own, Esc, and where focus goes. Only under a PollControlLive for deckId.
export function AskRoom({
  deckId,
  slide,
  asked,
  onAsk,
  covered,
  opener,
  buttonRef,
  page,
  children,
}: {
  deckId: string;
  // The presenter's slide.
  slide: number;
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
  const quick = useQuickPoll(deckId);
  const { off, close } = quick;
  const control = quick.control ?? quick.open;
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
      // An Esc that ends an IME composition is the input method's.
      if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing) onAsk(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onAsk]);

  // Where focus goes once the menu or the quick poll's panel has gone with it inside. A menu closed on this slide gives
  // it back to the button. A panel that goes (Back to the slide, or a move) gives it to the window: the presenter is
  // going on, so Space moves the talk, as with a slide's own poll. So too when a move is only heard of after the button
  // was given the focus, and when a poll shows while the button holds it: the button is off by then.
  const was = useRef({ open, showing, slide });
  const givenBack = useRef(false);
  useEffect(() => {
    const before = was.current;
    was.current = { open, showing, slide };
    const active = document.activeElement;
    const lost = active === null || active === document.body;
    // The menu closes on a press outside it too, which may leave focus on the window.
    const menuWent = before.open && !open && (lost || active === page.current);
    const panelWent = before.showing && !showing && lost;
    const button = opener.current;
    // The button that opened the menu is off on the new slide too.
    const movedOffButton =
      before.slide !== slide && active === button && (givenBack.current || (before.open && !open));
    const startedOnOffButton = !before.showing && showing && active === buttonRef.current;
    if (panelWent || movedOffButton || startedOnOffButton || (menuWent && before.slide !== slide)) {
      page.current?.focus({ preventScroll: true });
    } else if (menuWent && button) {
      button.focus();
      givenBack.current = true;
      button.addEventListener('blur', () => (givenBack.current = false), { once: true });
    }
  }, [open, showing, slide, opener, buttonRef, page]);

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
