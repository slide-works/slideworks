import { useCallback, useId, useRef, useState } from 'react';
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
const SHORT = '(max-height: 800px)';
// The column of Hand out, at the right of the line and of each row. The line keeps it free even with no button in it, so
// the fold button is never where Hand out is, folded or open: a second tap on the arrow hands nothing out. A share of the
// width at large text, so the words keep some room.
const COLUMN = 'w-[6.5rem] max-w-[40%] shrink-0';
// One line, and three in a strip that holds few letters (large text), where one line shows next to nothing.
const ONE_LINE = 'line-clamp-1 @max-[14rem]:line-clamp-3';
const RING =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-300';

// The phone remote's strip of files to hand out (C9): a card for each file now and a line for each one coming. It is
// outside the strips' fieldset, so it stays readable while another phone has control. handOutRoom.css finds it by its
// hand-out-strip class and makes room for it. Folded, one file now keeps its Hand out beside the line; with more, the
// line counts them and the buttons are in the open strip. At normal text size a press never changes the height of the
// folded strip.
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
  const { open, toggle } = useStripFold({ forceOpen: false, kept: !short });
  // A refusal below the edge of the open strip is scrolled into the strip's box, and nothing around the strip is. It
  // keeps its identity, so that it runs only as the message appears.
  const reveal = useCallback((message: HTMLElement | null) => {
    const box = message?.closest('[data-hand-out-list]');
    if (!message || !box) return;
    const { top, bottom } = message.getBoundingClientRect();
    const around = box.getBoundingClientRect();
    // As block: 'nearest' does.
    box.scrollTop +=
      bottom > around.bottom
        ? Math.min(bottom - around.bottom, top - around.top)
        : Math.min(top - around.top, 0);
  }, []);

  const rows = [
    ...now.map((file) => ({ file, when: 'Hand out now', isNow: true })),
    ...next.map((file) => ({ file, when: 'Next slide', isNow: false })),
    ...inTwo.map((file) => ({ file, when: 'In 2 slides', isNow: false })),
  ];
  // The one file whose card the folded line is.
  const only = !open && now.length === 1 ? now[0] : null;
  const more = next.length > 0 ? `+${next.length} next slide` : '';
  // A paper file is always still to pass round.
  const left = now.some((file) => !file.handedOut);
  const nameId = (file: PresenterFile) => `${ids}-${file.id}-name`;
  const offered = (file: PresenterFile) => file.audience && !file.handedOut;

  // Hand out, or that it has been: both in one box of one width, so that a hand-out moves nothing.
  const action = (file: PresenterFile) =>
    file.audience && (
      <div className="grid text-center text-xs leading-tight">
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
            className={`min-h-11 min-w-11 cursor-pointer rounded-md bg-[#5b7cff] px-1 font-semibold text-[#0b1020] aria-busy:opacity-60 aria-disabled:cursor-default aria-disabled:opacity-50 ${RING}`}
          >
            Hand out
          </button>
        )}
      </div>
    );

  // The words of the folded line for several files now, and for the fold button's name.
  const counted = () => {
    const refused = now.filter((file) => offered(file) && messages.has(file.id)).length;
    const paper = now.filter((file) => !file.audience).length;
    const given = now.filter((file) => file.handedOut).length;
    const files = now.length === 1 ? '1 file' : `${now.length} files`;
    const phones = given > 0 ? `${given} on the phones` : '';
    if (refused > 0) return { files: `${files}, ${refused} not handed out`, rest: more };
    const onPaper = paper > 0 ? `${paper} on paper` : '';
    return {
      when: left ? 'Hand out now' : undefined,
      files: left || !phones ? files : `${files}, ${phones}`,
      rest: [onPaper, left ? phones : '', more].filter(Boolean).join(', '),
    };
  };

  // The folded line. With a file now it is at least three lines high, and only a long refusal or large text makes it
  // higher.
  const line = () => {
    if (only !== null) {
      const why = offered(only) ? messages.get(only.id) : undefined;
      const off = offered(only) && !sessionLive;
      return (
        <span className="block min-h-[3.75em] leading-tight">
          {left && (
            <span
              data-testid={IDS.when}
              className={why === undefined ? 'block text-indigo-200' : 'sr-only'}
            >
              {/* Nothing can be handed out yet, so the next file's line takes this one's place. */}
              {off && more ? `Now, ${more}` : 'Hand out now'}
            </span>
          )}
          <span
            id={nameId(only)}
            data-testid={IDS.name}
            className={why !== undefined ? 'sr-only' : left ? ONE_LINE : 'line-clamp-2'}
          >
            {only.name}
          </span>
          {why !== undefined ? (
            <span data-testid={IDS.message} className="block font-normal text-red-300">
              {why}
            </span>
          ) : off ? (
            <span
              id={`${nameId(only)}-off`}
              data-testid={IDS.notLive}
              className="line-clamp-2 font-normal text-slate-400"
            >
              {NOT_LIVE}
            </span>
          ) : (
            <span className={`${ONE_LINE} font-normal text-slate-400`}>
              {!only.audience && <span data-testid={IDS.paper}>On paper. </span>}
              {more && `${more}${only.note ? ' · ' : ''}`}
              {only.note && <span data-testid={IDS.note}>{only.note}</span>}
            </span>
          )}
        </span>
      );
    }
    if (now.length > 0) {
      const { when, files, rest } = counted();
      return (
        <span className="block min-h-[3.75em] leading-tight">
          <span className="block">
            {when && (
              <span data-testid={IDS.when} className="text-indigo-200">
                {when}:{' '}
              </span>
            )}
            {files}
          </span>
          <span className="line-clamp-2 font-normal text-slate-400">{rest}</span>
        </span>
      );
    }
    const [first] = rows;
    return (
      <span data-testid={IDS.file} className="line-clamp-2">
        <span data-testid={IDS.when}>{first.when}</span> ·{' '}
        <span data-testid={IDS.name}>{first.file.name}</span>
        {rows.length > 1 && ` +${rows.length - 1}`}
      </span>
    );
  };

  // The name replaces what the button holds, so it says all of the folded line.
  const label = () => {
    if (open) return 'Files to hand out';
    if (only !== null) {
      return [
        left && 'Hand out now',
        only.name,
        !only.audience && 'On paper',
        only.note,
        only.handedOut && "On the audience's phones",
        offered(only) && !sessionLive && NOT_LIVE,
        offered(only) && messages.get(only.id),
        more,
      ]
        .filter(Boolean)
        .join(', ');
    }
    if (now.length > 0) {
      const { when, files, rest } = counted();
      return [when, files, rest].filter(Boolean).join(', ');
    }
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
          // Says that the focus is in the strip, on the fold button too, so that it doesn't drop to the page with it.
          data-file=""
          className="hand-out-strip @container mx-4 mt-3 shrink-0 rounded-xl border border-indigo-400/50 bg-indigo-950/60 wrap-anywhere [@media(max-height:600px)]:mt-1"
        >
          {/* The same elements folded and open, so that the fold button keeps the focus. */}
          <div
            data-testid={only ? IDS.file : undefined}
            data-file={only?.id}
            tabIndex={only ? -1 : undefined}
            className={`flex items-start gap-x-1 rounded-xl py-1 pr-2 ${RING}`}
          >
            <div className="min-w-0 flex-1">
              <StripFoldButton testId={IDS.fold} label={label()} open={open} onToggle={toggle}>
                {open ? 'Files to hand out' : line()}
              </StripFoldButton>
            </div>
            <div className={COLUMN}>{only && action(only)}</div>
          </div>
          {open && (
            // No scrollbar: one that takes width would move Hand out under the fold button.
            <div
              data-hand-out-list
              className="grid max-h-[30dvh] grid-cols-1 gap-2 overflow-y-auto px-2 pb-2 text-xs [scrollbar-width:none]"
            >
              {rows.map(({ file, when, isNow }) => (
                <div
                  key={file.id}
                  data-testid={IDS.file}
                  data-file={file.id}
                  role="group"
                  aria-labelledby={nameId(file)}
                  tabIndex={-1}
                  className={`flex items-start gap-x-1 rounded-md -outline-offset-2 focus-visible:outline-2 focus-visible:outline-indigo-300 ${isNow ? '' : 'text-slate-400'}`}
                >
                  <div className="min-w-0 flex-1">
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
                      <p ref={reveal} data-testid={IDS.message} className="text-red-300">
                        {messages.get(file.id)}
                      </p>
                    )}
                  </div>
                  {isNow && file.audience && <div className={COLUMN}>{action(file)}</div>}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </>
  );
}
