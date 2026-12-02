import { useEffect, useMemo, type ReactNode } from 'react';
import { useCaptionFeed, type CaptionSource } from '../../captions/captionFeed';
import { AUDIENCE_EVENT_METHOD, isAudienceEvent } from '../../guest/audienceEvents';
import { useLiveSessionContext } from '../../live/LiveSessionProvider';
import { useDeckConnection } from '../../realtime/useDeckConnection';
import { useJoin } from '../../slides/JoinContext';
import { ScreenCaptionsContext } from './useScreenCaptions';

export type ScreenCaptionsLiveProps = {
  deckId: string;
  // The same flag ScreenReactionsLive takes: the viewer may be a person who can present the deck.
  owner: boolean;
  children: ReactNode;
};

// The big screen's subtitles in the player and the audience window (SW-884 D18, D31), inside JoinProvider. For a person
// who can present the deck (confirmed by the deck's live session, as ScreenReactionsLive) it watches the deck's audience
// (WatchAudience, again after every reconnect, which also sends the current captionsState) while the deck is live and
// folds the caption and captionsState events into a feed. Null for a viewer the live session doesn't confirm, outside a
// JoinProvider and while not live. Whether the feed shows is the look's captions flag, decided by the layer.
export function ScreenCaptionsLive({ deckId, owner, children }: ScreenCaptionsLiveProps) {
  const inJoin = useJoin() !== null;
  const session = useLiveSessionContext();
  const confirmed = owner && deckId !== '' && inJoin && session.liveView !== null;
  const active = confirmed && session.live;
  const connection = useDeckConnection();

  // One source per deck and live session, so the feed starts again from nothing when either changes. The watch group
  // gets its catch-up from WatchAudience, so latestState is null.
  const source = useMemo<CaptionSource>(
    () => ({
      latestState: null,
      subscribe: (handler) =>
        active
          ? connection.on(AUDIENCE_EVENT_METHOD, (event: unknown) => {
              if (isAudienceEvent(event)) handler(event);
            })
          : () => undefined,
    }),
    // deckId is part of the scope: a new deck is a new source.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [active, connection, deckId],
  );
  const feed = useCaptionFeed(source);

  // After useCaptionFeed's own subscription, so the catch-up WatchAudience sends is not lost. A refusal means this viewer
  // can't present the deck: no captions come, and the big screen shows the room no error.
  useEffect(() => {
    if (!active) return;
    return connection.onUp(() => {
      connection.invoke('WatchAudience', deckId).then(undefined, () => undefined);
    });
  }, [active, connection, deckId]);

  return <ScreenCaptionsContext value={active ? feed : null}>{children}</ScreenCaptionsContext>;
}
