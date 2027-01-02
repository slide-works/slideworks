import { useId, useRef, useState } from 'react';
import { PRESSES_ENTER } from '../../presentation/presenter/usePresenterKeys';
import { StripFoldButton, useStripFold } from '../../remote/speaker/StripFold';
import type { PresenterFile } from '../types';
import { anyAhead } from './filesAhead';
import { HAND_OUT_STRIP_TEST_IDS as IDS } from './testIds';
import type { HandOutSlotProps } from './useHandOut';
import { ignoreHeldEnter, useHandOutPlace } from './useHandOutPlace';

const GIVEN = "✓ On the audience's phones";
const NOT_LIVE = 'Works once the session is live.';
// A screen this low starts with the strip folded, so the notes stay in view.
const SHORT = '(max-height: 700px)';
const RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300';

// The phone remote's strip of files to hand out (C9): a card for each file now and a line for each one coming. It is
// outside the strips' fieldset, so it stays readable while another phone has control. handOutRoom.css finds it by its
// hand-out-strip class and makes room for it. Folded, one file now keeps its Hand out beside the line; with more, the
// line counts them and the buttons are in the open strip. A press never changes the height of the folded strip.
export function HandOutStrip(props: HandOutSlotProps) {
  const anchor = useRef<HTMLDivElement>(null);
  const ids = useId();
  const { sessionLive, canPress } = props;
  // With no file left: Next, or the notes while Next is off.
  const { ahead, busy, messages, said, press, root, focusHandlers } = useHandOutPlace(props, () => {
    const page = anchor.current?.closest('main');
    return (
      page?.querySelector<HTMLElement>('[data-testid="speaker-next"]:enabled') ??
      page?.querySelector<HTMLElement>('[data-testid="speaker-notes"]')
    );
  });
  const [short] = useState(() => window.matchMedia(SHORT).matches);
  const { now, next, inTwo } = ahead;
  const { open, toggle } = useStripFold({
    // A refused file's button is only in the open strip when there are several.
    forceOpen: now.length > 1 && now.some((file) => messages.has(file.id)),
    kept: !short,
  });

  const rows = [
    ...now.map((file) => ({ file, when: 'Hand out now', isNow: true })),
    ...next.map((file) => ({ file, when: 'Next slide', isNow: false })),
    ...inTwo.map((file) => ({ file, when: 'In 2 slides', isNow: false })),
  ];
  // The one file whose card the folded line is.
  const only = !open && now.length === 1 ? now[0] : null;
  const nameId = (file: PresenterFile) => `${ids}-${file.id}-name`;
  const offered = (file: PresenterFile) => file.audience && !file.handedOut;

  // Hand out, or that it has been: both in one box of one width, so that a hand-out moves nothing.
  const action = (file: PresenterFile) =>
    file.audience && (
      <div className="ml-auto grid w-[6.5rem] max-w-full shrink-0 text-center text-xs leading-tight">
        {file.handedOut ? (
          <p data-testid={IDS.given} className="flex min-h-11 items-center justify-center">
            {GIVEN}
          </p>
        ) : (
          <button
            type="button"
            {...PRESSES_ENTER}
            data-testid={IDS.press}
            aria-describedby={sessionLive ? nameId(file) : `${nameId(file)} ${nameId(file)}-off`}
            aria-busy={busy.has(file.id)}
            aria-disabled={!sessionLive || !canPress || busy.has(file.id)}
            onClick={(event) => press(file, event)}
            onKeyDown={ignoreHeldEnter}
            className={`min-h-11 min-w-11 cursor-pointer rounded-md bg-[#5b7cff] px-2 font-semibold text-[#0b1020] aria-busy:opacity-60 aria-disabled:cursor-default aria-disabled:opacity-50 ${RING}`}
          >
            Hand out
          </button>
        )}
      </div>
    );

  // The folded line. Its words are three lines high whatever they say.
  const line = () => {
    if (only !== null) {
      const why = offered(only) ? messages.get(only.id) : undefined;
      return (
        <span className="block min-h-[3.75em] leading-tight">
          <span
            data-testid={IDS.when}
            className={why === undefined ? 'block text-indigo-200' : 'sr-only'}
          >
            Hand out now
          </span>
          <span
            id={nameId(only)}
            data-testid={IDS.name}
            className={why === undefined ? 'line-clamp-1' : 'sr-only'}
          >
            {only.name}
          </span>
          {why !== undefined ? (
            <span data-testid={IDS.message} className="line-clamp-3 font-normal text-red-300">
              {why}
            </span>
          ) : offered(only) && !sessionLive ? (
            <span
              id={`${nameId(only)}-off`}
              data-testid={IDS.notLive}
              className="line-clamp-2 font-normal text-slate-400"
            >
              {NOT_LIVE}
            </span>
          ) : (
            <span className="line-clamp-1 font-normal text-slate-400">
              {!only.audience && <span data-testid={IDS.paper}>On paper. </span>}
              {only.note && <span data-testid={IDS.note}>{only.note}</span>}
            </span>
          )}
        </span>
      );
    }
    if (now.length > 0) {
      const given = now.filter((file) => file.handedOut).length;
      return (
        <span className="block leading-tight">
          <span className="block text-indigo-200">Hand out now</span>
          <span className="line-clamp-1">
            {now.length === 1 ? '1 file' : `${now.length} files`}
            {given > 0 && `, ${given} on the phones`}
          </span>
        </span>
      );
    }
    const [first] = rows;
    return (
      <span data-testid={IDS.file} className="line-clamp-1">
        <span data-testid={IDS.when}>{first.when}</span> ·{' '}
        <span data-testid={IDS.name}>{first.file.name}</span>
        {rows.length > 1 && ` +${rows.length - 1}`}
      </span>
    );
  };

  const label = () => {
    if (open) return 'Files to hand out';
    if (only !== null) return `Hand out now: ${only.name}`;
    if (now.length > 0) return `Hand out now: ${now.length} files`;
    return `${rows[0].when}: ${rows[0].file.name}${rows.length > 1 ? `, and ${rows.length - 1} more` : ''}`;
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
          data-testid={IDS.strip}
          aria-label="Files to hand out"
          className="hand-out-strip mx-4 mt-3 shrink-0 rounded-xl border border-indigo-400/50 bg-indigo-950/60 wrap-anywhere [@media(max-height:600px)]:mt-1"
        >
          {/* The same elements folded and open, so that the fold button keeps the focus. */}
          <div
            data-testid={only ? IDS.file : undefined}
            data-file={only?.id}
            tabIndex={only ? -1 : undefined}
            className={`flex flex-wrap items-center gap-x-2 rounded-xl py-1 ${only?.audience ? 'pr-2' : ''} ${RING}`}
          >
            <div className="min-w-0 flex-[1_1_8rem]">
              <StripFoldButton
                testId={`${IDS.strip}-fold`}
                label={label()}
                open={open}
                onToggle={toggle}
              >
                {open ? 'Files to hand out' : line()}
              </StripFoldButton>
            </div>
            {only && action(only)}
          </div>
          {open && (
            <div className="grid max-h-[30dvh] gap-2 overflow-y-auto px-2 pb-2 text-xs">
              {rows.map(({ file, when, isNow }) => (
                <div
                  key={file.id}
                  data-testid={IDS.file}
                  data-file={file.id}
                  role="group"
                  aria-labelledby={nameId(file)}
                  tabIndex={-1}
                  className={`flex flex-wrap items-start gap-x-2 gap-y-1 rounded-md -outline-offset-2 focus-visible:outline-2 focus-visible:outline-indigo-300 ${isNow ? '' : 'text-slate-400'}`}
                >
                  <div className="min-w-0 flex-[1_1_8rem]">
                    <p data-testid={IDS.when} className={isNow ? 'font-bold text-indigo-200' : ''}>
                      {when}
                    </p>
                    <p
                      id={nameId(file)}
                      data-testid={IDS.name}
                      className={isNow ? 'font-semibold' : ''}
                    >
                      {file.name}
                    </p>
                    {isNow && file.note && (
                      <p data-testid={IDS.note} className="text-slate-400">
                        {file.note}
                      </p>
                    )}
                    {isNow && !file.audience && <p data-testid={IDS.paper}>On paper.</p>}
                    {isNow && offered(file) && !sessionLive && (
                      <p id={`${nameId(file)}-off`} data-testid={IDS.notLive}>
                        {NOT_LIVE}
                      </p>
                    )}
                    {isNow && offered(file) && messages.has(file.id) && (
                      <p data-testid={IDS.message} className="text-red-300">
                        {messages.get(file.id)}
                      </p>
                    )}
                  </div>
                  {isNow && action(file)}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}
