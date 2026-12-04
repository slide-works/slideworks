import type { ReactNode } from 'react';
import type { CaptionFeed } from '../../captions/captionFeed';
import { CAPTIONS_TEST_IDS as IDS } from '../../captions/testIds';
import type { CaptionLine } from '../../captions/types';
import { languageOf } from '../../translations/languages';
import { CaptionStatus } from './CaptionStatus';
import { ListenButton } from '../listen/ListenButton';
import { ListeningStrip, StripAppNote, StripResumeButton } from '../listen/ListeningStrip';
import { useListen } from '../listen/useListen';

// The English name of a language code, from the catalogue the guest language chip uses. A code the catalogue lacks is a
// contract violation, so it throws rather than showing a raw code.
function englishName(code: string): string {
  const language = languageOf(code);
  if (!language) throw new Error(`Caption language "${code}" is not in the language catalogue`);
  return language.englishName;
}

// "Subtitles · translated from {language}" when the newest line was translated, else "Subtitles".
function headerText(line: CaptionLine | undefined): string {
  return line && line.translated && line.lang !== line.from
    ? `Subtitles · translated from ${englishName(line.from)}`
    : 'Subtitles';
}

// A line as it is, or, while caption debug is on and the line carries its source, the source and the line side by side.
function WithSource({ line, children }: { line: CaptionLine; children: ReactNode }): ReactNode {
  if (line.source === undefined) return children;
  return (
    <div className="grid grid-cols-2 gap-3">
      <p data-testid={IDS.guestSource} lang={line.from} className="text-(--sw-night-muted)">
        {line.source}
      </p>
      {children}
    </div>
  );
}

// The subtitle strip under the slide: the last two finals in the guest's language, the line still being spoken in grey
// (as heard, or translated about every 1.5 s for other languages, SW-1354), a "not translated" marker on a line the translator failed, and
// Hide / Show subtitles. Hidden leaves only the Show button. Shown only while the speaker has subtitles on. While an admin
// has caption debug on, a translated line shows the text it came from on its left.
export function SubtitleStrip({
  feed,
  hidden,
  onHide,
  onShow,
}: {
  feed: CaptionFeed;
  hidden: boolean;
  onHide: () => void;
  onShow: () => void;
}): ReactNode {
  const { state, lines, partial } = feed;
  const { status } = useListen();
  // Listening replaces the header row (Listen and Hide give way to Stop) and the lines; a hidden strip keeps its Show button.
  const listeningStrip =
    !hidden && (status === 'listening' || status === 'paused' || status === 'pausedHeadphones');
  const resumable = status === 'resumable';
  if (!state || state.state === 'off') return null;
  const running = state.state === 'live';
  return (
    <section
      data-testid={IDS.guestStrip}
      aria-label="Subtitles"
      className={`flex shrink-0 flex-col gap-1.5 rounded-[10px] border px-3 py-2 text-(--sw-night-ink) ${listeningStrip ? 'border-violet-400/40 bg-violet-950/40' : 'border-white/10 bg-black/30'}`}
    >
      {!listeningStrip && (
        <div className="flex items-center gap-2 text-[11px] text-(--sw-night-muted)">
          {!hidden && <span data-testid={IDS.guestHeader}>{headerText(lines.at(-1))}</span>}
          {resumable ? <StripResumeButton /> : <ListenButton />}
          <button
            type="button"
            data-testid={hidden ? IDS.guestShow : IDS.guestHide}
            onClick={hidden ? onShow : onHide}
            className="ml-auto rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-(--sw-night-2)"
          >
            {hidden ? 'Show subtitles' : 'Hide subtitles'}
          </button>
        </div>
      )}
      {listeningStrip && <ListeningStrip feed={feed} />}
      {!hidden && !listeningStrip && !running && (
        <div className="text-sm text-(--sw-night-2)">
          <CaptionStatus state={state} />
        </div>
      )}
      {!hidden && !listeningStrip && running && (lines.length > 0 || partial) && (
        <div className="flex flex-col gap-1 text-sm leading-snug">
          <div role="log" aria-live="polite" className="flex flex-col gap-1">
            {lines.map((line) => (
              <WithSource key={line.seq} line={line}>
                <p data-testid={IDS.guestLine} lang={line.lang}>
                  {line.text}
                  {!line.translated && (
                    <span
                      data-testid={IDS.guestNotTranslated}
                      className="ml-2 rounded-full bg-white/10 px-1.5 py-px align-middle text-[10px] text-(--sw-night-muted)"
                    >
                      not translated
                    </span>
                  )}
                </p>
              </WithSource>
            ))}
          </div>
          {partial && (
            <WithSource line={partial}>
              <p
                data-testid={IDS.guestPartial}
                aria-hidden
                lang={partial.lang}
                className="text-(--sw-night-muted)"
              >
                {partial.text}
              </p>
            </WithSource>
          )}
        </div>
      )}
      {!hidden && resumable && <StripAppNote />}
    </section>
  );
}
