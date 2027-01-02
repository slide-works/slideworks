import { PRESSES_ENTER } from '../../presentation/presenter/usePresenterKeys';
import type { PresenterFile } from '../types';
import { anyAhead, filesAhead } from './filesAhead';
import { HAND_OUT_STRIP_TEST_IDS as IDS } from './testIds';
import { useHandOut, type HandOutSlotProps } from './useHandOut';

// The phone remote's strip of files to hand out (C9). It is outside the strips' fieldset, so it stays readable while
// another phone has control. handOutRoom.css finds it by its hand-out-strip class and makes room for it.
// TODO: a plain stand-in; the designed strip, with its focus and announcements, replaces it.
export function HandOutStrip({ deckId, files, slide, sessionLive, canPress }: HandOutSlotProps) {
  const { busy, messages, handOut, asHandedOut } = useHandOut(deckId, slide);
  const ahead = filesAhead(asHandedOut(files), slide);
  if (!anyAhead(ahead)) return null;
  const soon = (when: string, file: PresenterFile) => (
    <div key={file.id} data-testid={IDS.file}>
      <b data-testid={IDS.when}>{when}</b> · <span data-testid={IDS.name}>{file.name}</span>
    </div>
  );
  return (
    <section
      data-testid={IDS.strip}
      aria-label="Files to hand out"
      className="hand-out-strip mx-4 mt-3 grid shrink-0 gap-1 rounded-xl [@media(max-height:600px)]:py-1 border border-indigo-400/50 bg-indigo-950/60 px-3 py-2 text-xs wrap-anywhere [@media(max-height:600px)]:mt-1"
    >
      {ahead.now.map((file) => (
        <div key={file.id} data-testid={IDS.file} className="flex items-center gap-3">
          {/* Beside the button, not over it, so a short screen keeps its notes. */}
          <div className="min-w-0 flex-1">
            <h2 data-testid={IDS.when} className="font-bold text-indigo-200">
              Hand out now
            </h2>
            <p
              data-testid={IDS.name}
              className="font-semibold [@media(max-height:600px)]:line-clamp-1"
            >
              {file.name}
            </p>
            {file.note && (
              <p
                data-testid={IDS.note}
                className="text-slate-400 [@media(max-height:600px)]:line-clamp-1"
              >
                {file.note}
              </p>
            )}
            {!file.audience && <p data-testid={IDS.paper}>On paper.</p>}
            {file.audience && file.handedOut && (
              <p data-testid={IDS.given}>✓ On the audience's phones</p>
            )}
            {file.audience && !file.handedOut && !sessionLive && (
              <p data-testid={IDS.notLive}>Works once the session is live.</p>
            )}
            {messages.has(file.id) && (
              <p data-testid={IDS.message} role="alert" className="text-red-300">
                {messages.get(file.id)}
              </p>
            )}
          </div>
          {file.audience && !file.handedOut && (
            <button
              type="button"
              {...PRESSES_ENTER}
              data-testid={IDS.press}
              aria-busy={busy.has(file.id)}
              aria-disabled={!sessionLive || !canPress || busy.has(file.id)}
              onClick={() => sessionLive && canPress && handOut(file.id)}
              className="min-h-11 min-w-11 shrink-0 cursor-pointer rounded-md bg-[#5b7cff] px-3 font-semibold text-[#0b1020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300 aria-busy:opacity-60 aria-disabled:cursor-default aria-disabled:opacity-50"
            >
              Hand out
            </button>
          )}
        </div>
      ))}
      {ahead.next.map((file) => soon('Next slide', file))}
      {ahead.inTwo.map((file) => soon('In 2 slides', file))}
    </section>
  );
}
