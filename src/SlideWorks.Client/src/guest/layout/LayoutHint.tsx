import { useEffect, useRef } from 'react';
import { GUEST_TEST_IDS } from '../testIds';

// The one-time hint under the layout switch (D10). Got it, or a tap anywhere outside it, closes it for good.
// onGotIt runs for the Got it button only, before the hint closes, so focus can move off the button that is going away.
export function LayoutHint({ onDismiss, onGotIt }: { onDismiss: () => void; onGotIt: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && ref.current?.contains(event.target)) return;
      onDismiss();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [onDismiss]);
  return (
    <div
      ref={ref}
      role="status"
      data-testid={GUEST_TEST_IDS.layoutHint}
      className="absolute top-full right-0 z-10 mt-2 grid w-[190px] gap-1 rounded-[10px] bg-slate-200 px-[11px] py-[9px] text-[10.5px] leading-[1.35] text-[#0b1020] shadow-[0_10px_24px_rgb(0_0_0/.4)] before:absolute before:-top-1.5 before:right-5 before:border-[6px] before:border-t-0 before:border-transparent before:border-b-slate-200 before:content-['']"
    >
      <b className="text-[11.5px] leading-[1.3] font-bold">Two panes or one column</b>
      Pick how the talk looks when your phone is open. We'll remember it.
      <button
        type="button"
        data-testid={GUEST_TEST_IDS.layoutHintOk}
        onClick={() => {
          onGotIt();
          onDismiss();
        }}
        className="justify-self-end rounded px-1 font-bold text-[#3b5bdb] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b5bdb]"
      >
        Got it
      </button>
    </div>
  );
}
