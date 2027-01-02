import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { PRESSES_ENTER } from '../../presentation/presenter/usePresenterKeys';
import type { PresenterFile } from '../types';
import { anyAhead, filesAhead } from './filesAhead';
import { HAND_OUT_CARD_TEST_IDS as IDS } from './testIds';
import { useHandOut, type HandOutSlotProps } from './useHandOut';

const GIVEN = "✓ On the audience's phones";

// The presenter window's card of files to hand out (C9). Its root has the hand-out-card class and is there only with
// something to show: PresenterGrid gives it room by that. The status line beside it is always there, and says how a
// press went.
export function HandOutCard({ deckId, files, slide, sessionLive, canPress }: HandOutSlotProps) {
  const { busy, messages, handOut, asHandedOut } = useHandOut(deckId, slide);
  const marked = asHandedOut(files);
  const ahead = filesAhead(marked, slide);
  const ids = useId();
  const [said, setSaid] = useState('');
  // The files pressed and not yet answered, as they were: one may leave the deck before its answer.
  const [waiting, setWaiting] = useState<readonly PresenterFile[]>([]);

  // What was said of the slide before goes with it.
  const [saidOn, setSaidOn] = useState(slide);
  if (saidOn !== slide) {
    setSaidOn(slide);
    setSaid('');
  }

  const answered = waiting.filter((file) => !busy.has(file.id));
  if (answered.length > 0) {
    setWaiting(waiting.filter((file) => busy.has(file.id)));
    const results = answered.flatMap((file) => {
      const now = marked.find((other) => other.id === file.id);
      // Handed out wins over a lost answer: a later read can show that the press arrived.
      if (now?.handedOut || asHandedOut([file])[0].handedOut)
        return [`${file.name} is on the audience's phones.`];
      const why = messages.get(file.id);
      return why === undefined ? [] : [`${file.name}: ${why}`];
    });
    setSaid(results.join(' '));
  }

  const press = (file: PresenterFile, event: MouseEvent<HTMLButtonElement>) => {
    // The second click of a double click may land on a button that has moved up under the pointer.
    if (event.detail > 1 || !sessionLive || !canPress || busy.has(file.id)) return;
    // Safari doesn't focus a clicked button, and the focus goes on to the row from here.
    event.currentTarget.focus({ preventScroll: true });
    setSaid('');
    setWaiting((before) => [...before.filter((other) => other.id !== file.id), file]);
    handOut(file.id);
  };

  const { anchor, card, focusHandlers } = useKeptFocus();

  const row = (file: PresenterFile, when: string, now: boolean) => {
    const name = `${ids}-${file.id}-name`;
    const notLive = `${ids}-${file.id}-not-live`;
    const offered = now && file.audience && !file.handedOut;
    return (
      <div
        key={file.id}
        data-testid={IDS.file}
        data-file={file.id}
        role="group"
        aria-labelledby={name}
        tabIndex={-1}
        // The focus comes here from a button that went, and a second Space isn't meant for the talk.
        onKeyDown={(event) => {
          if (event.key === ' ' && event.target === event.currentTarget) event.preventDefault();
        }}
        className={`grid gap-1 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#93a8ff] ${now ? '' : 'text-[#a5b0c3]'}`}
      >
        <p data-testid={IDS.when} className={`text-sm font-bold ${now ? 'text-[#b9c8ff]' : ''}`}>
          {when}
        </p>
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <div className="min-w-0 flex-[1_1_8rem]">
            <p id={name} data-testid={IDS.name} className={now ? 'font-semibold' : ''}>
              {file.name}
            </p>
            {now && file.note && (
              <p data-testid={IDS.note} className="text-sm text-[#a5b0c3]">
                {file.note}
              </p>
            )}
          </div>
          {now && !file.audience && <p data-testid={IDS.paper}>On paper.</p>}
          {now && file.audience && (
            <div className="ml-auto grid min-w-0 justify-items-end">
              {/* Holds the room of the longer of the two, so that a hand-out moves nothing. */}
              <span aria-hidden="true" className="invisible col-start-1 row-start-1">
                {GIVEN}
              </span>
              {file.handedOut ? (
                <p
                  data-testid={IDS.given}
                  className="col-start-1 row-start-1 flex min-h-11 items-center"
                >
                  {GIVEN}
                </p>
              ) : (
                <button
                  type="button"
                  {...PRESSES_ENTER}
                  data-testid={IDS.press}
                  aria-describedby={sessionLive ? name : `${name} ${notLive}`}
                  aria-busy={busy.has(file.id)}
                  aria-disabled={!sessionLive || !canPress || busy.has(file.id)}
                  onClick={(event) => press(file, event)}
                  // A held Enter presses once, and doesn't send again after each refusal.
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && event.repeat) event.preventDefault();
                  }}
                  className="col-start-1 row-start-1 min-h-11 min-w-11 cursor-pointer rounded-md bg-[#5b7cff] px-3 font-semibold text-[#0b1020] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#93a8ff] aria-busy:opacity-60 aria-disabled:cursor-default aria-disabled:opacity-50"
                >
                  Hand out
                </button>
              )}
            </div>
          )}
        </div>
        {offered && !sessionLive && (
          <p id={notLive} data-testid={IDS.notLive} className="text-sm text-[#a5b0c3]">
            Works once the session is live.
          </p>
        )}
        {offered && messages.has(file.id) && (
          <p data-testid={IDS.message} className="text-sm text-red-300">
            {messages.get(file.id)}
          </p>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Positioned, so that the hidden line stays inside it and never makes the page scroll. */}
      <div ref={anchor} className="relative">
        <p role="status" className="hand-out-said sr-only">
          {said}
        </p>
      </div>
      {anyAhead(ahead) && (
        <section
          ref={card}
          {...focusHandlers}
          data-testid={IDS.card}
          aria-label="Files to hand out"
          className={`hand-out-card mb-3 grid gap-2 rounded-lg border px-3 py-2.5 text-sm wrap-anywhere ${ahead.now.length > 0 ? 'border-[#4a63b8] bg-[#16203c]' : 'border-[#2a3448] bg-[#111827]'}`}
        >
          {/* One list, so that a file's row, and the focus on it, stays as the file comes nearer or goes by. */}
          {[
            ...ahead.now.map((file) => row(file, 'Hand out now', true)),
            ...ahead.next.map((file) => row(file, 'Next slide', false)),
            ...ahead.inTwo.map((file) => row(file, 'In 2 slides', false)),
          ]}
        </section>
      )}
    </>
  );
}

// A button or a row can go while it has the focus: the file is handed out, removed or left behind. The focus then goes
// to the file's row, else to another row, else to the window itself, and never drops to the page.
function useKeptFocus() {
  const anchor = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLElement>(null);
  // The file whose row has the focus. React sends no blur for an element it removes, so this outlives the row.
  const held = useRef<string | null>(null);
  useLayoutEffect(() => {
    const file = held.current;
    const active = document.activeElement;
    if (file === null || (active !== null && active !== document.body)) return;
    held.current = null;
    const to =
      card.current?.querySelector<HTMLElement>(`[data-file="${file}"]`) ??
      card.current?.querySelector<HTMLElement>('[data-file]') ??
      anchor.current?.closest('main');
    to?.focus();
  });
  return {
    anchor,
    card,
    focusHandlers: {
      onFocus: (event: { target: Element }) => {
        held.current = event.target.closest<HTMLElement>('[data-file]')?.dataset.file ?? null;
      },
      onBlur: (event: { target: Element }) => {
        // A window that loses the focus blurs the element and leaves it the active one: it still has it.
        if (document.activeElement !== event.target) held.current = null;
      },
    },
  };
}
