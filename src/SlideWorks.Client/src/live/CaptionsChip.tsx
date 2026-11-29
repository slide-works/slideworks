import { CAPTIONS_TEST_IDS } from '../captions/testIds';
import type { CaptionsState } from '../captions/types';
import { useLiveSessionContext } from './LiveSessionProvider';

// The words on the chip for a room state; null when there is nothing to show (off, or no state yet).
export function captionsChipText(state: CaptionsState | null): string | null {
  if (state === null || state.state === 'off') return null;
  const name = state.speakerName;
  switch (state.state) {
    case 'live': {
      const codes = state.listening.map((code) => code.toUpperCase()).join(' + ');
      return ['Subtitles', codes, name === null ? null : `${name}'s phone`]
        .filter((part) => part !== null && part !== '')
        .join(' · ');
    }
    case 'reconnecting':
      return 'Phone offline · catching up';
    case 'paused':
      // speakerName is set whenever the room isn't off (L2).
      if (name !== null && state.pausedBy === 'leftApp') return `Paused · ${name} left the app`;
      if (name !== null && state.pausedBy === 'handedOver')
        return `Paused · control moved to ${name}`;
      return 'Subtitles paused';
  }
}

// The presenter window's subtitles chip (D20): live with the languages listened for and whose phone, paused, the
// speaker's phone left the app, or offline. Nothing while the subtitles are off or the deck isn't live.
export function CaptionsChip() {
  const { live, captions } = useLiveSessionContext();
  const text = live ? captionsChipText(captions) : null;
  if (text === null || captions === null) return null;
  const tone =
    captions.state === 'live' ? 'bg-ok/25 text-ok-soft' : 'bg-amber-400/20 text-amber-300';
  return (
    <span
      data-testid={CAPTIONS_TEST_IDS.ccChip}
      data-state={captions.state}
      role="status"
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold ${tone}`}
    >
      <i aria-hidden="true" className="size-[7px] rounded-full bg-current" />
      <span data-testid={CAPTIONS_TEST_IDS.ccChipState}>{text}</span>
    </span>
  );
}
