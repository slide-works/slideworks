import { useMemo, type ReactNode } from 'react';
import { CountdownSourceProvider } from '../countdown/CountdownSource';
import type { Countdown } from '../countdown/types';
import { ScreenLanguage } from '../i18n/ScreenLanguage';
import { useLiveSessionContext } from '../live/LiveSessionProvider';
import {
  OpenResponseScreenStatic,
  quickScreenOf,
  screenOfControl,
} from '../openResponses/OpenResponseScreenLive';
import { useOpenResponsePanel } from '../openResponses/presenter/useOpenResponseControl';
import { usePollControl } from '../polls/presenter/usePollControl';
import { useQaControl } from '../qa/presenter/useQaControl';
import { QA_SCREEN_PENDING, QaScreenProvider, qaScreenStateOf } from '../qa/screen/QaScreenContext';
import { useQuickOpen } from '../quickPolls/useQuickPoll';
import { PollScreenProvider, pollScreenOf } from '../slides/PollContext';
import type { Wheel } from '../wheel/types';
import { WheelSourceProvider } from '../wheel/WheelSource';

// What the room's screen shows of the live polls, word clouds, open answers and questions, for the Now preview in the
// presenter window and on the phone remote. It maps what the page's control providers already hold to the screen
// providers the player uses, so it sends no request of its own, and what the room can't see yet stays hidden. As on the
// big screen, there is nothing live until the deck is.
export function RoomScreen({
  deckId,
  slide,
  countdown,
  wheel,
  children,
}: {
  deckId: string;
  slide: number;
  // The presentation's countdown, null when it has none and left out until the window has joined. It runs whether or
  // not the deck is live, so it isn't held back as the rest is.
  countdown?: Countdown | null;
  // The same for the wheel of the slide on screen. A preview never spins it.
  wheel?: Wheel | null;
  children: ReactNode;
}) {
  const session = useLiveSessionContext();
  const live = session.liveView !== null && session.live;
  const poll = usePollControl(deckId).control;
  const open = useOpenResponsePanel(deckId).control;
  const qa = useQaControl(deckId).control;
  const quickOpen = useQuickOpen();
  // A quick word cloud or short text lies over the slide, as a quick poll does.
  const quickScreen = live && quickOpen ? quickScreenOf(screenOfControl(slide, quickOpen)) : null;
  const countdownSource = useMemo(
    () => (countdown === undefined ? undefined : { countdown, settled: true }),
    [countdown],
  );
  const wheelSource = useMemo(() => (wheel === undefined ? undefined : { wheel }), [wheel]);
  return (
    <ScreenLanguage language={live ? (qa?.speakerLanguage ?? null) : null}>
      <PollScreenProvider source={quickScreen ?? (live && poll ? pollScreenOf(poll) : null)}>
        <OpenResponseScreenStatic events={live && open ? [screenOfControl(slide, open)] : []}>
          <QaScreenProvider
            state={!live ? { kind: 'none' } : qa ? qaScreenStateOf(qa) : QA_SCREEN_PENDING}
          >
            <CountdownSourceProvider source={countdownSource}>
              <WheelSourceProvider source={wheelSource}>{children}</WheelSourceProvider>
            </CountdownSourceProvider>
          </QaScreenProvider>
        </OpenResponseScreenStatic>
      </PollScreenProvider>
    </ScreenLanguage>
  );
}
