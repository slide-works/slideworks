// The ref of a `dialog-foot`: the buttons are pinned over the foot of what scrolls, so its scroll padding keeps what
// gets focus, or is scrolled to, clear of them. Measured, as a refusal or large text makes the foot taller.
export function pinFoot(foot: HTMLElement) {
  const scroller = foot.closest<HTMLElement>('.overflow-y-auto')!;
  const observer = new ResizeObserver(() => {
    // A foot with no box of its own (`display: contents`) leaves the padding to the one that has.
    if (foot.offsetHeight > 0) scroller.style.scrollPaddingBottom = `${foot.offsetHeight + 8}px`;
  });
  observer.observe(foot);
  return () => {
    observer.disconnect();
    scroller.style.scrollPaddingBottom = '';
  };
}
