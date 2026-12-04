import { useRef } from 'react';
import { GUEST_TEST_IDS } from '../testIds';
import { LayoutHint } from './LayoutHint';
import { useGuestLayout, type GuestLayoutPick } from './useGuestLayout';

const BUTTON =
  'grid h-[22px] w-7 place-items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-glow)';

function Icon({ two }: { two: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      className="size-[15px]"
    >
      {two ? (
        <>
          <rect x="1.5" y="3" width="13" height="10" rx="1.5" />
          <path d="M9.5 3v10" />
        </>
      ) : (
        <rect x="4" y="2" width="8" height="12" rx="1.5" />
      )}
    </svg>
  );
}

// The guest's layout switch (D10, C5): two icons, two panes and one column, shown only on an unfolded phone. The one
// showing now is pressed; under Auto that is the one Auto shows. The first time it shows, a hint points at it.
export function LayoutSwitch() {
  const { layout, setPick, switchShown, hintShown, dismissHint } = useGuestLayout();
  const buttons = useRef<Record<'two' | 'one', HTMLButtonElement | null>>({ two: null, one: null });
  if (!switchShown) return null;
  const choose = (pick: GuestLayoutPick) => {
    dismissHint();
    setPick(pick);
  };
  const button = (pick: 'two' | 'one', label: string, testId: string) => (
    <button
      type="button"
      ref={(el) => {
        buttons.current[pick] = el;
      }}
      data-testid={testId}
      aria-label={label}
      aria-pressed={layout === pick}
      onClick={() => choose(pick)}
      className={`${BUTTON} ${layout === pick ? 'bg-slate-200 text-[#0b1020]' : 'text-slate-400'}`}
    >
      <Icon two={pick === 'two'} />
    </button>
  );
  return (
    <span className="relative flex-none">
      <span
        role="group"
        aria-label="Layout"
        data-testid={GUEST_TEST_IDS.layoutSwitch}
        className="inline-flex gap-0.5 rounded-lg bg-white/[.08] p-0.5 outline-1 outline-white/10"
      >
        {button('two', 'Two panes', GUEST_TEST_IDS.layoutTwo)}
        {button('one', 'One column', GUEST_TEST_IDS.layoutOne)}
      </span>
      {hintShown && (
        <LayoutHint
          onDismiss={dismissHint}
          onGotIt={() => buttons.current[layout === 'one' ? 'one' : 'two']?.focus()}
        />
      )}
    </span>
  );
}
