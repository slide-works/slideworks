import { useEffect, useRef, type ReactNode } from 'react';
import type { CaptionFeed } from '../../captions/captionFeed';
import { CAPTIONS_TEST_IDS as IDS } from '../../captions/testIds';
import { useCaptionChoices, type CaptionChoices } from '../listen/useCaptionChoices';
import { useCaptionLines } from '../listen/useCaptionLines';
import { useListen } from '../listen/useListen';
import { CaptionStatus } from './CaptionStatus';

const TEXT: Record<CaptionChoices['captionSize'], string> = {
  s: 'text-xs',
  m: 'text-sm',
  l: 'text-xl',
};

// The height of the band below the slide (Below mode). GuestFollowing shrinks the slide by the same amount.
export const BELOW_BAND_CLASS = 'h-16';

// Caption lines for a phone turned sideways: over the bottom of the full-screen slide, film style (D17, D22), or in a
// fixed-height band below it, as the guest chose in the Captions menu (D23). Absolutely placed, so a line arriving
// moves nothing. They sit above the tap layer (fixed inset-0 z-10) and let every tap through. While listening, the line
// being read has a violet edge and the next waits under it, dimmer; large text shows only the line being read. Nothing
// while the guest hid the captions or the speaker has them off.
export function LandscapeCaptions({ feed }: { feed: CaptionFeed }): ReactNode {
  const { state, lines } = feed;
  const history = useCaptionLines(feed);
  const { captionSize, captionPlace, captionsShown } = useCaptionChoices();
  const { status, readingSeq, nextSeq, setLandscapeCaptions } = useListen();
  const present = state !== null && state.state !== 'off';
  const visible = captionsShown && present;
  // The controller holds the Wake Lock while landscape captions are on screen (C6) and lets go when they leave: it is told
  // each change once, and told false when this unmounts (the phone turned upright).
  const told = useRef(false);
  const tell = useRef(setLandscapeCaptions);
  useEffect(() => {
    tell.current = setLandscapeCaptions;
    if (told.current === visible) return;
    told.current = visible;
    setLandscapeCaptions(visible);
  }, [visible, setLandscapeCaptions]);
  useEffect(
    () => () => {
      if (told.current) tell.current(false);
    },
    [],
  );
  if (!visible || !state) return null;
  const running = state.state === 'live';
  if (running && lines.length === 0) return null;

  const reading =
    status === 'listening' ? history.find((line) => line.seq === readingSeq) : undefined;
  const next = history.find((line) => line.seq === nextSeq);
  const shownLines = reading ? (captionSize === 'l' || !next ? [reading] : [reading, next]) : lines;
  const below = captionPlace === 'below';
  return (
    <div
      data-testid={IDS.guestStrip}
      data-place={captionPlace}
      className={`pointer-events-none fixed inset-x-0 z-[15] flex flex-col items-center gap-1 px-6 text-center leading-snug text-(--sw-night-ink) ${TEXT[captionSize]} ${
        below ? `bottom-0 ${BELOW_BAND_CLASS} justify-center overflow-hidden bg-black` : 'bottom-3'
      }`}
    >
      {running ? (
        shownLines.map((line) => {
          const isReading = line === reading;
          return (
            <p
              key={line.seq}
              data-testid={IDS.guestLine}
              data-reading={reading ? isReading : undefined}
              lang={line.lang}
              className={`max-w-[90%] rounded-md px-3 py-1 ${below ? '' : 'bg-black/70'} ${
                isReading ? 'border-l-4 border-violet-400' : reading ? 'opacity-60' : ''
              }`}
            >
              {line.text}
            </p>
          );
        })
      ) : (
        <div className="rounded-md bg-black/70 px-3 py-1">
          <CaptionStatus state={state} />
        </div>
      )}
    </div>
  );
}
