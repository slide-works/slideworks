import type { ReactNode } from 'react';
import { ScreenLanguage } from '../i18n/ScreenLanguage';
import { useLiveSessionContext } from '../live/LiveSessionProvider';
import { OpenResponseScreenStatic, screenOfControl } from '../openResponses/OpenResponseScreenLive';
import { useOpenResponsePanel } from '../openResponses/presenter/useOpenResponseControl';
import { usePollControl } from '../polls/presenter/usePollControl';
import { useQaControl } from '../qa/presenter/useQaControl';
import { QA_SCREEN_PENDING, QaScreenProvider, qaScreenStateOf } from '../qa/screen/QaScreenContext';
import { PollScreenProvider, pollScreenOf } from '../slides/PollContext';

// What the room's screen shows of the live polls, word clouds, open answers and questions, for the Now preview in the
// presenter window and on the phone remote. It maps what the page's control providers already hold to the screen
// providers the player uses, so it sends no request of its own, and what the room can't see yet stays hidden. As on the
// big screen, there is nothing live until the deck is.
export function RoomScreen({
  deckId,
  slide,
  children,
}: {
  deckId: string;
  slide: number;
  children: ReactNode;
}) {
  const session = useLiveSessionContext();
  const live = session.liveView !== null && session.live;
  const poll = usePollControl(deckId).control;
  const open = useOpenResponsePanel(deckId).control;
  const qa = useQaControl(deckId).control;
  return (
    <ScreenLanguage language={live ? (qa?.speakerLanguage ?? null) : null}>
      <PollScreenProvider source={live && poll ? pollScreenOf(poll) : null}>
        <OpenResponseScreenStatic events={live && open ? [screenOfControl(slide, open)] : []}>
          <QaScreenProvider
            state={!live ? { kind: 'none' } : qa ? qaScreenStateOf(qa) : QA_SCREEN_PENDING}
          >
            {children}
          </QaScreenProvider>
        </OpenResponseScreenStatic>
      </PollScreenProvider>
    </ScreenLanguage>
  );
}
