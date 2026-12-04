import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { CAPTIONS_TEST_IDS } from '../../captions/testIds';
import type { CaptionLine } from '../../captions/types';
import { CaptionsDebugBar } from './CaptionsDebugBar';
import styles from './CaptionsLayer.module.css';
import {
  addFinals,
  dropBlocksBefore,
  EMPTY_ROLL,
  partialBlock,
  type RollLine,
  type RollState,
} from './rollUp';
import { useScreenCaptions } from './useScreenCaptions';

type Block = { id: number; lines: RollLine[]; partial: CaptionLine | null };

// The captions over the big screen's canvas (SW-884 D18, D31, changed by SW-1260): the run's finals, in the deck's big
// screen captions language (as heard by default), then the line still being spoken, a little quieter. Each line is marked
// with its language. It shows only while the deck look's captions flag is on, the room is live and there is a line to
// show; with no provider it renders nothing, so the deck page, RenderPage and thumbnails are unchanged.
//
// The room reads it top to bottom, so nothing in it ever moves down or sideways: the box has a fixed size and position
// (bottom left, beside the join bar), the text is left-aligned and flows on at the bottom, and the text only ever rolls
// up. Once the box is full, each new row pushes the text up by a row and the oldest row leaves at the top. When a
// final comes in shorter than its partial, the text stays where it is and the space at the bottom waits for the next
// line. Blocks that have rolled off are dropped, and a spacer of their height takes their place, so the rest doesn't move.
//
// While an admin has caption debug on, translated lines carry the text they came from, and CaptionsDebugBar shows the two
// side by side instead.
export function CaptionsLayer({ enabled }: { enabled: boolean }) {
  const feed = useScreenCaptions();
  const live = enabled && feed !== null && feed.state?.state === 'live';
  const [roll, setRoll] = useState<RollState>(EMPTY_ROLL);
  const [seenLines, setSeenLines] = useState<CaptionLine[] | null>(null);
  const [spacer, setSpacer] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const offset = useRef(0);

  // While hidden the run starts again from nothing; while live each new list of finals is added to the roll.
  if (!live) {
    if (seenLines !== null) {
      setSeenLines(null);
      setRoll(EMPTY_ROLL);
      setSpacer(0);
    }
  } else if (feed.lines !== seenLines) {
    setSeenLines(feed.lines);
    setRoll((current) => addFinals(current, feed.lines));
  }

  const lastSeq = roll.lines.at(-1)?.seq ?? -Infinity;
  const partial = live && feed.partial !== null && feed.partial.seq > lastSeq ? feed.partial : null;
  const visible = live && (roll.lines.length > 0 || partial !== null);

  useLayoutEffect(() => {
    const box = boxRef.current;
    const track = trackRef.current;
    if (!box || !track) {
      offset.current = 0;
      return;
    }
    // Roll up far enough to show the last row, and never back down.
    const next = Math.max(offset.current, track.offsetHeight - box.clientHeight);
    if (next !== offset.current) {
      offset.current = next;
      track.style.transform = `translateY(${-next}px)`;
    }
    // Drop the blocks above the box, keeping the last one; the spacer takes their place.
    const blocks = [...track.querySelectorAll<HTMLElement>('[data-block]')];
    let keep = 0;
    while (keep < blocks.length - 1 && blocks[keep].offsetTop + blocks[keep].offsetHeight <= next)
      keep += 1;
    if (keep > 0) {
      setSpacer(blocks[keep].offsetTop);
      setRoll((current) => dropBlocksBefore(current, Number(blocks[keep].dataset.block)));
    }
  }, [roll, partial, spacer]);

  if (!visible) return null;
  // Caption debug is on when the lines carry their source: show the side-by-side box instead of the roll-up.
  if (feed.lines.some((line) => line.source !== undefined) || partial?.source !== undefined)
    return <CaptionsDebugBar lines={feed.lines} partial={partial} />;

  const blocks: Block[] = [];
  for (const line of roll.lines) {
    const last = blocks.at(-1);
    if (last?.id === line.block) last.lines.push(line);
    else blocks.push({ id: line.block, lines: [line], partial: null });
  }
  if (partial !== null) {
    const id = partialBlock(roll);
    const last = blocks.at(-1);
    if (last?.id === id) last.partial = partial;
    else blocks.push({ id, lines: [], partial });
  }

  return (
    <div className={styles.bar} data-testid={CAPTIONS_TEST_IDS.screenBar} aria-live="off">
      <div ref={boxRef} className={styles.window}>
        <div ref={trackRef} className={styles.track}>
          <div style={{ height: spacer }} aria-hidden="true" />
          {blocks.map((block) => (
            <p key={block.id} className={styles.block} data-block={block.id}>
              {block.lines.map((line, index) => (
                <Fragment key={line.seq}>
                  {index > 0 && ' '}
                  <span data-testid={CAPTIONS_TEST_IDS.screenLine} lang={line.lang}>
                    {line.text}
                  </span>
                </Fragment>
              ))}
              {block.partial !== null && (
                <>
                  {block.lines.length > 0 && ' '}
                  <span
                    className={styles.partial}
                    data-testid={CAPTIONS_TEST_IDS.screenPartial}
                    lang={block.partial.lang}
                  >
                    {block.partial.text}
                  </span>
                </>
              )}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
