import {
  readChoices,
  readVoice,
  writeChoice,
  writeVoice,
  type ListenRate,
  type ZhHantVoice,
} from '@slideworks/core/liveSpeech/listenChoices';
import { SIDE_SHEET_WIDTH } from '@slideworks/core/layout/foldLayout';
import { platform } from '@slideworks/core/platform';
import { normaliseTag, pickVoice, voiceTargets } from '@slideworks/core/liveSpeech/voicePick';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useGuestLayout } from '../layout/useGuestLayout';
import { PLAY_STORE_URL } from '../../pages/AppPairPage';
import { languageOf } from '../../translations/languages';
import { HeadphonesIcon } from './HeadphonesIcon';
import { LISTEN_TEST_IDS as IDS } from './testIds';
import { useListen } from './useListen';
import type { WebVoice } from './types';
import { VoiceList, type VoiceRow } from './VoiceList';

const RATES: ListenRate[] = [0.8, 1, 1.25, 1.5];
const ZH_HANT_LABELS: Record<ZhHantVoice, string> = {
  'zh-HK': '粵語 Cantonese',
  'zh-TW': '國語 Mandarin',
};
const PANEL = 'inset-y-0 right-0 left-auto w-80 max-h-none rounded-l-3xl';
const SHEET = 'inset-y-0 right-0 left-auto max-h-none rounded-l-3xl';
const BOTTOM = 'inset-x-0 bottom-0 mx-auto max-w-md max-h-[80dvh] rounded-t-3xl';

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

// The voices that speak the language: those one of its targets selects (never across Chinese varieties, C4).
function voicesFor(voices: WebVoice[], language: string, zhHant: ZhHantVoice | null): WebVoice[] {
  const targets = voiceTargets(language, zhHant).map(normaliseTag);
  return voices.filter((voice) => pickVoice([voice], targets) !== null);
}

// The Listen sheet (D10, C12): a bottom sheet on a portrait phone, a right-hand
// panel when the phone is sideways, a 340-wide side sheet on an unfolded screen. Start is the tap
// iOS needs before speechSynthesis will speak. It shows nothing while closed. Choices are remembered (C5).
export function ListenSheet({ placement }: { placement: 'bottom' | 'side' }): ReactNode {
  const listen = useListen();
  const { sheetOpen, language: code, voices } = listen;
  if (!sheetOpen || !code) return null;
  return <Open key={voices === null ? 'checking' : 'ready'} placement={placement} code={code} />;
}

function Open({ placement, code }: { placement: 'bottom' | 'side'; code: string }): ReactNode {
  const listen = useListen();
  const { voices, closeSheet, preview, start } = listen;
  const { sideSheets } = useGuestLayout();
  const shape = placement === 'side' ? 'panel' : sideSheets ? 'sheet' : 'bottom';
  const section = useRef<HTMLElement>(null);
  const store = platform().persistentStore();
  const [rate, setRate] = useState<ListenRate>(() => readChoices(store).rate);
  const [zhHant, setZhHant] = useState<ZhHantVoice | null>(() => readChoices(store).zhHant);
  const [voiceId, setVoiceId] = useState<string | null>(() => readVoice(store, code));

  useEffect(() => {
    const opener = document.activeElement;
    section.current?.querySelector<HTMLElement>('button')?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  const language = languageOf(code);
  const name = language?.name ?? code;
  const isZhHant = code === 'zh-Hant';
  const speaker = listen.speakerName;

  const keys = (event: KeyboardEvent) => {
    if (event.key === 'Escape') closeSheet();
    if (event.key !== 'Tab') return;
    const items = [
      ...(section.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]') ?? []),
    ];
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = event.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : (at + 1) % items.length;
    event.preventDefault();
    items[next].focus();
  };

  // What the guest can choose between.
  let rows: VoiceRow[] = [];
  let selected: string | null = null;
  let chosenVoice: string | null = null;
  let chosenZh: ZhHantVoice | null = null;
  if (voices) {
    if (isZhHant) {
      rows = (['zh-HK', 'zh-TW'] as const).flatMap((variant) => {
        const voice = pickVoice(voices, voiceTargets(code, variant).map(normaliseTag));
        return voice
          ? [
              {
                id: variant,
                voiceId: voice.id,
                title: ZH_HANT_LABELS[variant],
                detail: `${voice.name} · ${voice.lang}`,
              },
            ]
          : [];
      });
      selected = rows.find((row) => row.id === zhHant)?.id ?? rows[0]?.id ?? null;
      chosenZh = selected as ZhHantVoice | null;
      chosenVoice = rows.find((row) => row.id === selected)?.voiceId ?? null;
    } else {
      const candidates = voicesFor(voices, code, null);
      rows = candidates.map((voice) => ({
        id: voice.id,
        voiceId: voice.id,
        title: voice.name,
        detail: `${name} · this phone's voice`,
      }));
      const remembered = candidates.find((voice) => voice.id === voiceId);
      const best = remembered ?? pickVoice(candidates, voiceTargets(code, null).map(normaliseTag));
      selected = best?.id ?? null;
      chosenVoice = selected;
    }
  }
  // Worked out from the voices this open found, never from an earlier failed Start: after the guest installs a voice and
  // reopens, the refreshed list decides.
  const noVoice = voices !== null && rows.length === 0;

  const pick = (id: string) => {
    if (isZhHant) {
      setZhHant(id as ZhHantVoice);
      writeChoice(store, 'zhHant', id as ZhHantVoice);
    } else {
      setVoiceId(id);
      writeVoice(store, code, id);
    }
  };
  const chooseRate = (value: ListenRate) => {
    setRate(value);
    writeChoice(store, 'rate', value);
  };

  return (
    <>
      <div aria-hidden onClick={closeSheet} className="fixed inset-0 z-30 bg-black/50" />
      <section
        ref={section}
        data-testid={IDS.sheet}
        data-placement={shape === 'bottom' ? 'bottom' : 'side'}
        role="dialog"
        aria-modal="true"
        aria-labelledby="listen-sheet-heading"
        onKeyDown={keys}
        className={`fixed z-40 flex flex-col gap-3 overflow-y-auto border border-(--sw-night-line) bg-[#161d33] px-5 pt-4 pb-5 text-white ${shape === 'panel' ? PANEL : shape === 'sheet' ? SHEET : BOTTOM}`}
        style={shape === 'sheet' ? { width: SIDE_SHEET_WIDTH } : undefined}
      >
        <div className="flex items-start gap-2">
          <h2 id="listen-sheet-heading" className="flex-1 font-head text-lg font-bold">
            Listen in {name}
          </h2>
          <button
            type="button"
            data-testid={IDS.sheetClose}
            aria-label="Close"
            onClick={closeSheet}
            className="rounded-full bg-white/10 px-2.5 py-0.5 text-sm"
          >
            ×
          </button>
        </div>
        {voices === null && (
          <p
            data-testid={IDS.voicesLoading}
            role="status"
            className="text-sm text-(--sw-night-muted)"
          >
            Checking voices…
          </p>
        )}
        {noVoice && (
          <>
            <div
              data-testid={IDS.noVoice}
              className="rounded-xl border border-[#fdba74]/50 bg-[#fdba74]/10 p-3 text-sm"
            >
              <p className="font-semibold text-[#fdba74]">This phone has no {name} voice.</p>
              <p className="text-(--sw-night-2)">
                The browser would read the {name} lines in another language's voice, so Listen is
                off.
              </p>
            </div>
            <p className="rounded-xl bg-white/5 p-3 text-sm text-(--sw-night-2)">
              {isIos()
                ? `Add one: Settings › Accessibility › Spoken Content › Voices › ${name}. Then reopen this sheet.`
                : `Add one: Settings › Text-to-speech › Preferred engine › Install voice data › ${name}. Then reopen this sheet.`}
            </p>
          </>
        )}
        {voices !== null && !noVoice && (
          <>
            <p className="text-sm text-(--sw-night-muted)">
              {isZhHant
                ? 'Traditional Chinese can be read in two spoken languages.'
                : `Your phone reads each translated line aloud, about 2 seconds after ${speaker} says it.`}
            </p>
            <h3 className="text-[11px] font-semibold tracking-wider text-(--sw-night-muted) uppercase">
              {isZhHant ? 'Spoken as' : 'Voice'}
            </h3>
            <VoiceList
              label={isZhHant ? 'Spoken as' : 'Voice'}
              rows={rows}
              selected={selected}
              onPick={pick}
              onTry={preview}
              testId={isZhHant ? IDS.zhHantChoice : IDS.voiceOption}
            />
            <h3 className="text-[11px] font-semibold tracking-wider text-(--sw-night-muted) uppercase">
              Speed
            </h3>
            <div
              role="radiogroup"
              aria-label="Speed"
              className="grid grid-cols-4 gap-1 rounded-xl bg-white/5 p-1"
            >
              {RATES.map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={value === rate}
                  data-testid={IDS.speed}
                  data-rate={value}
                  onClick={() => chooseRate(value)}
                  className={`min-h-10 rounded-lg text-sm ${value === rate ? 'bg-white text-black' : 'text-(--sw-night-2)'}`}
                >
                  {value}×
                </button>
              ))}
            </div>
            <p className="rounded-xl bg-white/5 p-3 text-sm text-(--sw-night-2)">
              {isZhHant
                ? 'Remembered on this phone for next time.'
                : "Use headphones. The voice plays wherever your phone plays sound, and the browser can't choose."}
            </p>
            {!isZhHant && (
              <p className="rounded-xl bg-white/5 p-3 text-sm text-(--sw-night-2)">
                Your screen stays on while you listen.
              </p>
            )}
          </>
        )}
        <button
          type="button"
          data-testid={IDS.start}
          disabled={voices === null || noVoice || chosenVoice === null}
          onClick={() => {
            // The default counts as a choice: remember it so the sheet doesn't ask again (C5).
            if (chosenZh) writeChoice(store, 'zhHant', chosenZh);
            start({ voiceId: chosenVoice, rate, zhHant: chosenZh });
          }}
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-(--sw-accent) font-semibold text-white disabled:opacity-40"
        >
          <HeadphonesIcon />
          Start listening
        </button>
        {noVoice ? (
          <button
            type="button"
            data-testid={IDS.keepReading}
            onClick={closeSheet}
            className="min-h-12 rounded-xl border border-(--sw-night-line) font-semibold"
          >
            Keep reading subtitles
          </button>
        ) : (
          <p className="text-center text-sm text-(--sw-night-2)">
            Choose headphones or the speaker, and listen with the screen off:{' '}
            <a data-testid={IDS.appLink} href={PLAY_STORE_URL} className="underline">
              get the SlideWorks app
            </a>
          </p>
        )}
      </section>
    </>
  );
}
