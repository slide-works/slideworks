import { PRESSES_ENTER } from '../../presentation/presenter/usePresenterKeys';
import type { PresenterFile } from '../types';
import { anyAhead, filesAhead } from './filesAhead';
import { HAND_OUT_CARD_TEST_IDS as IDS } from './testIds';
import { useHandOut, type HandOutSlotProps } from './useHandOut';

// The presenter window's card of files to hand out (C9). Its root has the hand-out-card class and is there only with
// something to show: PresenterGrid gives it room by that.
// TODO: a plain stand-in; the designed card, with its focus and announcements, replaces it.
export function HandOutCard({ deckId, files, slide, sessionLive, canPress }: HandOutSlotProps) {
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
      data-testid={IDS.card}
      aria-label="Files to hand out"
      className="hand-out-card mb-3 grid gap-2 rounded-lg border border-[#4a63b8] bg-[#16203c] px-3 py-2.5 wrap-anywhere"
    >
      {ahead.now.map((file) => (
        <div key={file.id} data-testid={IDS.file} className="grid gap-1">
          <h2 data-testid={IDS.when} className="font-bold text-[#b9c8ff]">
            Hand out now
          </h2>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <div className="min-w-0 flex-[1_1_8rem]">
              <p data-testid={IDS.name} className="font-semibold">
                {file.name}
              </p>
              {file.note && (
                <p data-testid={IDS.note} className="text-[#a5b0c3]">
                  {file.note}
                </p>
              )}
            </div>
            {!file.audience ? (
              <p data-testid={IDS.paper}>On paper.</p>
            ) : file.handedOut ? (
              <p data-testid={IDS.given}>✓ On the audience's phones</p>
            ) : (
              <button
                type="button"
                {...PRESSES_ENTER}
                data-testid={IDS.press}
                aria-busy={busy.has(file.id)}
                aria-disabled={!sessionLive || !canPress || busy.has(file.id)}
                onClick={() => sessionLive && canPress && handOut(file.id)}
                className="min-h-11 min-w-11 cursor-pointer rounded-md bg-[#5b7cff] px-3 font-semibold text-[#0b1020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#93a8ff] aria-busy:opacity-60 aria-disabled:cursor-default aria-disabled:opacity-50"
              >
                Hand out
              </button>
            )}
          </div>
          {file.audience && !file.handedOut && !sessionLive && (
            <p data-testid={IDS.notLive}>Works once the session is live.</p>
          )}
          {messages.has(file.id) && (
            <p data-testid={IDS.message} role="alert" className="text-red-300">
              {messages.get(file.id)}
            </p>
          )}
        </div>
      ))}
      {ahead.next.map((file) => soon('Next slide', file))}
      {ahead.inTwo.map((file) => soon('In 2 slides', file))}
    </section>
  );
}
