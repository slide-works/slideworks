import { useId, useRef } from 'react';
import { PRESSES_ENTER } from '../../presentation/presenter/usePresenterKeys';
import type { PresenterFile } from '../types';
import { anyAhead } from './filesAhead';
import { HAND_OUT_CARD_TEST_IDS as IDS } from './testIds';
import type { HandOutSlotProps } from './useHandOut';
import { ignoreHeldEnter, useHandOutPlace } from './useHandOutPlace';

const GIVEN = "✓ On the audience's phones";

// How long after a press has sent the focus to a row a Space there is still taken for a second press.
const SECOND_PRESS_MS = 1000;

// The presenter window's card of files to hand out (C9). Its root has the hand-out-card class and is there only with
// something to show: PresenterGrid gives it room by that. The status line beside it is always there, and says how a
// press went.
export function HandOutCard(props: HandOutSlotProps) {
  const anchor = useRef<HTMLDivElement>(null);
  const ids = useId();
  const { sessionLive, canPress } = props;
  // A Hand out button was pressed and still has the focus.
  const pressed = useRef(false);
  // When the focus then went on to a row. Null for a row focused any other way.
  const landedAt = useRef<number | null>(null);
  // With nothing else to take it, the focus is the window's.
  const { ahead, busy, messages, said, press, root, focusHandlers } = useHandOutPlace(props, () =>
    anchor.current?.closest('main'),
  );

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
        onFocus={(event) => {
          if (event.target !== event.currentTarget) return;
          landedAt.current = pressed.current ? event.timeStamp : null;
          pressed.current = false;
        }}
        // A held Space, or a second one right after a press, isn't meant for the talk. Any later one is "next".
        onKeyDown={(event) => {
          if (event.key !== ' ' || event.target !== event.currentTarget) return;
          const at = landedAt.current;
          if (event.repeat || (at !== null && event.timeStamp - at < SECOND_PRESS_MS))
            event.preventDefault();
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
                  onClick={(event) => {
                    pressed.current = true;
                    press(file, event);
                  }}
                  // A window that loses the focus leaves the button the active element: the press still holds.
                  onBlur={(event) => {
                    if (document.activeElement !== event.currentTarget) pressed.current = false;
                  }}
                  onKeyDown={ignoreHeldEnter}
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
          ref={root}
          {...focusHandlers}
          data-testid={IDS.card}
          aria-label="Files to hand out"
          className={`hand-out-card mb-2 grid gap-2 rounded-lg border px-3 py-2.5 text-sm wrap-anywhere ${ahead.now.length > 0 ? 'border-[#4a63b8] bg-[#16203c]' : 'border-[#2a3448] bg-[#111827]'}`}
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
