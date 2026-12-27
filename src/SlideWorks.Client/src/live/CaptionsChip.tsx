import { CAPTIONS_TEST_IDS } from '../captions/testIds';
import type { CaptionsState } from '../captions/types';
import { languageOf } from '../translations/languages';
import { CaptionsChipBoundary } from './CaptionsChipBoundary';
import { useLiveSessionContext } from './LiveSessionProvider';

// A language's short label from the catalogue (EN, ไทย). A code the catalogue lacks is a contract violation, so it
// throws rather than showing a raw code (as the guest subtitle strip does).
function shortOf(code: string): string {
  const language = languageOf(code);
  if (!language) throw new Error(`Caption language "${code}" is not in the language catalogue`);
  return language.short;
}

// The words on the chip for a room state; null when there is nothing to show (off, or no state yet).
export function captionsChipText(state: CaptionsState | null): string | null {
  if (state === null || state.state === 'off') return null;
  const name = state.speakerName;
  if (name === null) return null; // L2: a room that isn't off names its speaker; the hook refuses one that doesn't.
  switch (state.state) {
    case 'live':
      return ['Subtitles', state.listening.map(shortOf).join(' + '), `${name}'s phone`]
        .filter((part) => part !== '')
        .join(' · ');
    case 'reconnecting':
      return 'Phone offline · catching up';
    case 'paused':
      if (state.pausedBy === 'leftApp') return `Paused · ${name} left the app`;
      if (state.pausedBy === 'handedOver') return `Paused · control moved to ${name}`;
      return 'Subtitles paused';
  }
}

// The narrow form: the languages while live, a word otherwise. The dot carries the rest.
function captionsChipShortText(state: CaptionsState): string {
  if (state.state === 'live') return state.listening.map(shortOf).join(' + ');
  return state.state === 'reconnecting' ? 'Offline' : 'Paused';
}

// True when the chip has something to show: the deck is live and the room isn't off. The top bar gates its slot on this.
// It reads the state only, never the language catalogue, so a bad code is the chip's to throw (inside its boundary).
export function useCaptionsChipVisible(): boolean {
  const { live, captions } = useLiveSessionContext();
  return live && captions !== null && captions.state !== 'off' && captions.speakerName !== null;
}

// The chip and its top bar slot wrapper inside one error boundary, as the presenter top bar draws it: when the chip
// throws, the wrapper goes with it, so no empty flex item is left behind.
export function ContainedCaptionsChip({ tablet = false }: { tablet?: boolean }) {
  const { captions } = useLiveSessionContext();
  return (
    <CaptionsChipBoundary resetKey={captions}>
      {/* On a tablet the wrapper has no box, so a chip that steps aside leaves no gap in the bar. */}
      <div data-testid="presenter-captions-chip" className={tablet ? 'contents' : undefined}>
        <CaptionsChip tablet={tablet} />
      </div>
    </CaptionsChipBoundary>
  );
}

// The presenter window's subtitles chip (D20): live with the languages listened for and whose phone, paused, the
// speaker's phone left the app, or offline. Nothing while the subtitles are off or the deck isn't live. Below the wide
// breakpoint it shrinks to the state dot and the short text, keeping the full words as its name and title. On a tablet
// it is always short, and while all is well it leaves a `topbar` container that is short of room. It stays for screen
// readers there, so that a pause is still announced.
export function CaptionsChip({ tablet = false }: { tablet?: boolean }) {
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
      aria-label={text}
      title={text}
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-semibold ${tone}${tablet && captions.state === 'live' ? ' @max-[50rem]/topbar:sr-only' : ''}`}
    >
      <i aria-hidden="true" className="size-[7px] rounded-full bg-current" />
      <span
        data-testid={CAPTIONS_TEST_IDS.ccChipState}
        className={tablet ? 'hidden' : 'hidden min-[1500px]:inline'}
      >
        {text}
      </span>
      <span
        aria-hidden="true"
        data-testid="captions-cc-chip-short"
        className={tablet ? undefined : 'min-[1500px]:hidden'}
      >
        {captionsChipShortText(captions)}
      </span>
    </span>
  );
}
