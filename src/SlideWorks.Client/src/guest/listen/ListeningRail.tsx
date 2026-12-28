import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { languageName } from '@slideworks/core/i18n';
import { useAppLanguage } from '../../i18n/AppLanguage';
import { useT } from '../../i18n/useT';
import { languageOf } from '../../translations/languages';
import { HeadphonesIcon } from './HeadphonesIcon';
import { useRailSide, useSafeAreaInsets } from './safeArea';
import { LISTEN_TEST_IDS as IDS } from './testIds';
import { useListen } from './useListen';

// A narrower bar than this (px) cannot hold the rail, so it becomes a corner pill over the slide (D24).
const MIN_BAR = 36;
const RAIL_WIDTH = 28;
const SKIP_MS = 6000;

function useViewport(): { width: number; height: number } {
  const [size, setSize] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  useEffect(() => {
    const read = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, []);
  return size;
}

// True for SKIP_MS after skippedAt (a performance.now() value, D45). A skip arrives as it happens, so only the value
// the rail mounts with can already be old: that one is checked against the clock once, at mount, and never shows. A
// timer takes the skip away at the end of its window.
function useSkipWindow(skippedAt: number | null): boolean {
  const [done, setDone] = useState<number | null>(() =>
    skippedAt !== null && performance.now() - skippedAt >= SKIP_MS ? skippedAt : null,
  );
  useEffect(() => {
    if (skippedAt === null) return undefined;
    const left = SKIP_MS - (performance.now() - skippedAt);
    const timer = setTimeout(() => setDone(skippedAt), Math.max(left, 0));
    return () => clearTimeout(timer);
  }, [skippedAt]);
  return skippedAt !== null && done !== skippedAt;
}

function Bars({ paused }: { paused: boolean }): ReactNode {
  if (paused)
    return (
      <span aria-hidden className="text-[9px] leading-none">
        ❚❚
      </span>
    );
  return (
    <span aria-hidden className="flex h-3 items-end gap-0.5">
      {[0.5, 1, 0.7].map((height, i) => (
        <span
          key={i}
          className="w-0.5 rounded-full bg-current motion-safe:animate-pulse"
          style={{ height: `${height * 100}%`, animationDelay: `${i * 150}ms` }}
        />
      ))}
    </span>
  );
}

// What a listening guest sees in landscape (D24, D25): headphones, level bars, the language's short label and ↷{n}
// for 6 s after a skip, in the black bar beside the slide on the side away from the island or punch hole. With no
// bar, a corner pill over the slide. Amber while paused.
// With room it is an unseen copy of that pill, for a row along the top of the screen to lay out at its end so that
// nothing in the row covers the pill; with no pill on screen it is nothing. The row is 8px in from the screen's sides.
export function ListeningRail({ room: keepsRoom = false }: { room?: boolean }): ReactNode {
  const t = useT();
  const { ui } = useAppLanguage();
  const { status, language, skipped, skippedAt } = useListen();
  const insets = useSafeAreaInsets();
  const side = useRailSide();
  const viewport = useViewport();
  const skipShown = useSkipWindow(skippedAt) && skipped > 0;

  if (status !== 'listening' && status !== 'paused' && status !== 'pausedHeadphones') return null;
  const paused = status !== 'listening';
  const known = language === null ? undefined : languageOf(language);

  const slide = Math.min(viewport.width, (viewport.height * 16) / 9);
  const bar = (viewport.width - slide) / 2;
  const inset = insets[side];
  const room = bar - inset;
  const asRail = room >= MIN_BAR;
  if (keepsRoom && asRail) return null;

  const place: CSSProperties = keepsRoom
    ? { [side === 'left' ? 'marginLeft' : 'marginRight']: inset }
    : asRail
      ? { [side]: inset + (room - RAIL_WIDTH) / 2, top: '50%', transform: 'translateY(-50%)' }
      : { [side]: Math.max(inset, 0) + 8, top: 8 };
  const position = keepsRoom
    ? `invisible shrink-0 ${side === 'left' ? 'order-first' : ''}`
    : 'pointer-events-none fixed z-10';

  return (
    <div
      role={keepsRoom ? undefined : 'img'}
      aria-hidden={keepsRoom || undefined}
      aria-label={
        keepsRoom
          ? undefined
          : paused
            ? t('Paused')
            : t('Listening in {language}', {
                language: language === null ? '' : languageName(language, ui),
              })
      }
      data-testid={keepsRoom ? undefined : IDS.rail}
      data-tone={paused ? 'paused' : 'listening'}
      style={place}
      className={`${position} flex items-center gap-1 rounded-full border px-1.5 py-1.5 text-[10px] font-semibold ${
        asRail ? 'w-7 flex-col' : 'bg-black/70 px-2.5 py-1'
      } ${
        paused
          ? 'border-amber-400/60 bg-amber-950/80 text-amber-300'
          : 'border-(--sw-accent-glow)/50 bg-(--sw-night-surface,#161d33) text-white'
      }`}
    >
      <HeadphonesIcon />
      <Bars paused={paused} />
      {known && <span aria-hidden>{known.short}</span>}
      {skipShown && (
        <span aria-hidden data-testid={IDS.railSkip} className="text-amber-300">
          ↷{skipped}
        </span>
      )}
    </div>
  );
}
