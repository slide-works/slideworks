import { useEffect, useState, type ReactNode } from 'react';
import type { CaptionFeed } from '../../captions/captionFeed';
import { languageOf } from '../../translations/languages';
import { CaptionStatus } from '../captions/CaptionStatus';
import { LISTEN_TEST_IDS as IDS } from './testIds';
import { useCaptionLines } from './useCaptionLines';
import { useListen } from './useListen';

// How long "Skipped n lines" stays up after a skip (AC6), on the performance.now() clock (D45).
export const SKIP_NOTE_MS = 6000;

// The guest's own name for a language code. A code the catalogue lacks is a contract violation, so it throws.
function nativeName(code: string | null): string {
  const language = code === null ? undefined : languageOf(code);
  if (!language) throw new Error(`Listening language "${code}" is not in the language catalogue`);
  return language.name;
}

const skipExpired = (skippedAt: number | null): boolean =>
  skippedAt !== null && performance.now() >= skippedAt + SKIP_NOTE_MS;

// True until SKIP_NOTE_MS after a skip. Whether a skip is already old is decided when it first reaches this component
// (on the performance.now clock, D45), so an expired note never paints; a timer ends a live one while mounted.
function useSkipNoteVisible(skipped: number, skippedAt: number | null): boolean {
  const [seen, setSeen] = useState({ at: skippedAt, expired: skipExpired(skippedAt) });
  if (seen.at !== skippedAt) setSeen({ at: skippedAt, expired: skipExpired(skippedAt) });
  const [timedOut, setTimedOut] = useState<number | null>(null);
  useEffect(() => {
    if (skippedAt === null) return;
    const remaining = Math.max(0, skippedAt + SKIP_NOTE_MS - performance.now());
    const timer = setTimeout(() => setTimedOut(skippedAt), remaining);
    return () => clearTimeout(timer);
  }, [skippedAt]);
  const expired = seen.at === skippedAt ? seen.expired : skipExpired(skippedAt);
  return skipped > 0 && skippedAt !== null && !expired && timedOut !== skippedAt;
}

const skipText = (n: number): string => `Skipped ${n} ${n === 1 ? 'line' : 'lines'} to stay live`;

// The strip body while the guest listens (D21 narrowed by D30): the line being read, clamped to 3 lines with a violet
// edge, the next one clamped to 1, and a reserved row for the skip note, so lines arriving never move the page. Lines are
// found by seq in the finals seen so far (up to 20); one older than that shows nothing. While the speaker has subtitles paused it shows the built
// status line instead. The header carries "Listening · {language}" with Stop, or "Paused · {language}" with Resume.
export function ListeningStrip({ feed }: { feed: CaptionFeed }): ReactNode {
  const listen = useListen();
  const noteVisible = useSkipNoteVisible(listen.skipped, listen.skippedAt);
  const paused = listen.status === 'paused' || listen.status === 'pausedHeadphones';
  const name = nativeName(listen.language);
  const history = useCaptionLines(feed);
  const reading = history.find((line) => line.seq === listen.readingSeq);
  const next = history.find((line) => line.seq === listen.nextSeq);
  const speakerStatus = feed.state && feed.state.state !== 'live' ? feed.state : null;
  return (
    <div data-testid={IDS.strip} className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2 text-[11px] font-medium text-violet-200">
        <span data-testid={IDS.stripHeader}>{`${paused ? 'Paused' : 'Listening'} · ${name}`}</span>
        <button
          type="button"
          data-testid={paused ? IDS.resume : IDS.stop}
          onClick={paused ? listen.resume : listen.stop}
          className="ml-auto rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-(--sw-night-2)"
        >
          {paused ? 'Resume' : 'Stop'}
        </button>
      </div>
      <div className="flex h-[118px] flex-col gap-1 overflow-hidden text-sm leading-[22px]">
        {speakerStatus ? (
          <div className="min-h-0 flex-1 text-(--sw-night-2)">
            <CaptionStatus state={speakerStatus} />
          </div>
        ) : (
          <>
            <div className="h-[66px]">
              {reading && (
                <p
                  data-testid={IDS.readingLine}
                  lang={reading.lang}
                  className="line-clamp-3 border-l-2 border-violet-400 pl-2 text-(--sw-night-ink)"
                >
                  {reading.text}
                </p>
              )}
            </div>
            <div className="h-[22px]">
              {next && (
                <p
                  data-testid={IDS.nextLine}
                  lang={next.lang}
                  className="line-clamp-1 pl-2.5 text-(--sw-night-muted)"
                >
                  {next.text}
                </p>
              )}
            </div>
          </>
        )}
        <div className="h-[18px] text-[11px] text-violet-200">
          {noteVisible && (
            <p data-testid={IDS.skipNote} role="status">
              {skipText(listen.skipped)}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

// "Resume" in the strip header after a lock, where Listen sits otherwise (D12).
export function StripResumeButton(): ReactNode {
  const { resume } = useListen();
  return (
    <button
      type="button"
      data-testid={IDS.resume}
      onClick={resume}
      className="rounded-full bg-violet-500 px-2.5 py-0.5 text-[11px] font-medium text-white"
    >
      Resume
    </button>
  );
}

// What the app does that the page can't, under the lines after a lock.
export function StripAppNote(): ReactNode {
  return (
    <p className="text-[11px] text-(--sw-night-muted)">
      The SlideWorks app keeps playing with the screen off.
    </p>
  );
}
