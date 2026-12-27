import { CAPTIONS_TEST_IDS } from '../../captions/testIds';

type Props = {
  // The display name of the phone that holds control.
  name: string;
  onTakeControl(): void;
};

// Shown on a phone that doesn't hold control of the talk (D41): it is read-only until it takes control back.
export function ControlBanner({ name, onTakeControl }: Props) {
  return (
    <div
      data-testid={CAPTIONS_TEST_IDS.controlBanner}
      role="status"
      className="mx-4 mt-2 flex items-center justify-between gap-3 rounded-xl border border-amber-300/40 bg-amber-950/60 px-3 py-2.5 text-sm sideways:mt-0 pointer-coarse:[@media(max-height:600px)]:mt-1 pointer-coarse:[@media(max-height:600px)]:py-1"
    >
      <span>
        <b data-testid={CAPTIONS_TEST_IDS.controlBannerName}>{name}</b> took control
      </span>
      <button
        type="button"
        data-testid={CAPTIONS_TEST_IDS.controlTakeControl}
        onClick={onTakeControl}
        className="tap shrink-0 rounded-lg bg-[#3b5bdb] px-3 py-2 font-semibold text-white focus-visible:outline-2 focus-visible:outline-indigo-300"
      >
        Take control
      </button>
    </div>
  );
}
