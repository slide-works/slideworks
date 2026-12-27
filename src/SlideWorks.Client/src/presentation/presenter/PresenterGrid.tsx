import type { ReactNode } from 'react';
import { useOpenResponsePanel } from '../../openResponses/presenter/useOpenResponseControl';
import { usePollControl } from '../../polls/presenter/usePollControl';
import type { PresenterTablet } from './presenterLayout';

// The window's two columns: the slide now, and what is next with the panels and the notes. While a poll, a word cloud, open
// answers or the Questions panel is open, the notes go under the slide on a wide window, so they stay on screen.
export function PresenterGrid({
  tablet,
  deckId,
  questionsOpen,
  now,
  side,
  notes,
  children,
}: {
  tablet: PresenterTablet;
  deckId: string;
  questionsOpen: boolean;
  now: ReactNode;
  side: ReactNode;
  notes: ReactNode;
  children: ReactNode;
}) {
  const poll = usePollControl(deckId);
  const open = useOpenResponsePanel(deckId);
  const panelOpen = questionsOpen || poll.control !== null || open.control !== null;
  // The notes keep one parent and only change their grid cell: drawn anew, they would scroll back to the top.
  // On a tablet the grid scrolls in the room between the bars. What lies over it (children) stays over that room,
  // however far it has scrolled, so the box around the grid is what they are placed in.
  return (
    <div className={tablet ? 'relative flex min-h-0 flex-1 flex-col overflow-hidden' : 'contents'}>
      <div
        className={`grid flex-1 content-start gap-4 p-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:content-stretch ${tablet ? 'min-h-0 overflow-y-auto' : 'relative'}`}
      >
        <div
          className={`grid min-w-0 lg:col-start-1 lg:row-start-1 ${panelOpen ? '' : 'lg:row-span-2'}`}
        >
          {now}
        </div>
        <div
          className={`flex min-w-0 flex-col gap-4 lg:col-start-2 lg:row-start-1 ${panelOpen ? 'lg:row-span-2' : ''}`}
        >
          {side}
        </div>
        {notes && (
          <div
            className={`flex min-w-0 flex-col lg:row-start-2 ${panelOpen ? 'lg:col-start-1' : 'lg:col-start-2'}`}
          >
            {notes}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
