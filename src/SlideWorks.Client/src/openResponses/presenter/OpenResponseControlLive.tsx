import { useContext, useMemo, type ReactNode } from 'react';
import { QuickPollContext, useQuickOpenSource } from '../../quickPolls/useQuickPoll';
import { OpenResponseControlContext, useOpenResponseSource } from './useOpenResponseControl';

export type OpenResponseControlLiveProps = {
  deckId: string;
  // The presenter's slide, 1-based.
  slide: number;
  children: ReactNode;
};

// Holds the presenter hook for the presenter window and the phone remote. Children read it with useOpenResponsePanel.
// Under PollControlLive it also gives useQuickPoll a quick word cloud or short text (SW-619).
export function OpenResponseControlLive({ deckId, slide, children }: OpenResponseControlLiveProps) {
  const { value, quick } = useOpenResponseSource(deckId, slide);
  const source = useMemo(() => ({ deckId, value }), [deckId, value]);
  const outer = useContext(QuickPollContext);
  const quickSource = useQuickOpenSource(outer?.deckId === deckId ? outer : null, quick);
  return (
    <OpenResponseControlContext value={source}>
      <QuickPollContext value={quickSource ?? outer}>{children}</QuickPollContext>
    </OpenResponseControlContext>
  );
}
