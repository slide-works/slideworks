import { useLayoutEffect, useRef, useState } from 'react';
import type { AudienceFile } from '../../guest/audienceEvents';
import { useGuestLayout } from '../../guest/layout/useGuestLayout';
import { useT } from '../../i18n/useT';
import { GuestFileRow } from './GuestFileRow';
import { GUEST_FILE_TEST_IDS } from './testIds';
import { forThisSlide } from './texts';
import { focusLost, getOf, onlyWindowBlurred, useRowFocus } from './useRowFocus';

export type SlideFilesCardProps = { code: string; files: AudienceFile[] };

// "For this slide", under the slide: the files that go with the slide on screen (those the state marks `here`). No card
// when there are none. Hidden with the tab bar on a phone held sideways. It keeps the focus on the screen: when the
// focused row goes with the slide or is taken away and none follows it, the focus stays at the slide; when two panes
// become one and the Files or Questions tab hides the card, it goes to that tab's side.
export function SlideFilesCard({ code, files }: SlideFilesCardProps) {
  const t = useT();
  // Where the focus goes at the slide, there only while it holds it.
  const [atSlide, setAtSlide] = useState(false);
  const slideStart = useRef<HTMLSpanElement>(null);
  const { box, focused, onFocus, onBlur } = useRowFocus(files, () => setAtSlide(true));
  useLayoutEffect(() => {
    if (!atSlide) return;
    // Never scrolled to: nobody sees the marker, and the next Tab scrolls.
    if (focusLost()) slideStart.current?.focus({ preventScroll: true });
    // Something else has taken the focus since (GuestTabs lands on Slide when the Files tab goes): the marker goes again.
    else queueMicrotask(() => setAtSlide(false));
  }, [atSlide]);

  const { layout } = useGuestLayout();
  useLayoutEffect(() => {
    const at = focused.current;
    const card = box.current;
    if (at === null || !card?.contains(document.activeElement)) return;
    if (card.getClientRects().length > 0) return;
    // The same file in the Files tab if that is what shows, else the selected tab.
    const inPanel = getOf(
      document.querySelector(`[data-testid="${GUEST_FILE_TEST_IDS.panel}"]`),
      at,
    );
    const to = inPanel?.getClientRects().length
      ? inPanel
      : document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    to?.focus();
  }, [layout, box, focused]);

  return (
    <>
      {atSlide && (
        <span
          ref={slideStart}
          tabIndex={-1}
          onBlur={(event) => {
            if (!onlyWindowBlurred(event)) setAtSlide(false);
          }}
          data-testid={GUEST_FILE_TEST_IDS.slideStart}
          className="sr-only"
        >
          {t('Slide')}
        </span>
      )}
      {files.length > 0 && (
        <div
          ref={box}
          onFocus={onFocus}
          onBlur={onBlur}
          data-testid={GUEST_FILE_TEST_IDS.card}
          className="mb-3 flex shrink-0 flex-col gap-[9px] rounded-xl border border-[#4a63b8] bg-[#1a2747] p-3 [@media(orientation:landscape)_and_(max-height:500px)]:hidden"
        >
          <b className="text-sm font-semibold">{forThisSlide(t)}</b>
          {files.map((file) => (
            <div key={file.id} data-file={file.id} className="contents">
              <GuestFileRow file={file} code={code} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
