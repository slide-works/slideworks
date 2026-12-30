import { createContext, useContext, type Ref } from 'react';

// The presenter window's Ask the room button, for the tool bar and the tablet's More menu, which the page doesn't hand
// props to. Null outside the presenter window: neither then draws the button.
export type AskButtonValue = {
  // The menu or sheet is open.
  open: boolean;
  // Why it is off (ASK_OFF), or null.
  off: string | null;
  // A quick poll or its result is on screen.
  showing: boolean;
  toggle(): void;
  // The tool bar's button, where focus goes back to when the menu closes.
  buttonRef: Ref<HTMLButtonElement>;
};

export const AskContext = createContext<AskButtonValue | null>(null);

export const useAsk = () => useContext(AskContext);
