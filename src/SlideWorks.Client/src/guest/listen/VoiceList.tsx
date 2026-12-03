import type { ReactNode } from 'react';
import { LISTEN_TEST_IDS as IDS } from './testIds';

export type VoiceRow = { id: string; voiceId: string; title: string; detail: string };

// The voices the guest can pick, one radio row each with a Try button that speaks one line in that voice.
export function VoiceList({
  label,
  rows,
  selected,
  onPick,
  onTry,
  testId,
}: {
  label: string;
  rows: VoiceRow[];
  selected: string | null;
  onPick: (id: string) => void;
  onTry: (id: string) => void;
  testId: string;
}): ReactNode {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      data-testid={IDS.voicePicker}
      className="flex flex-col gap-2"
    >
      {rows.map((row) => {
        const on = row.id === selected;
        return (
          <div
            key={row.id}
            className={`flex min-h-12 items-center gap-3 rounded-xl border px-3 py-2 ${on ? 'border-(--sw-accent-glow) bg-white/10' : 'border-(--sw-night-line) bg-white/5'}`}
          >
            <button
              type="button"
              role="radio"
              aria-checked={on}
              data-testid={testId}
              data-voice={row.id}
              onClick={() => onPick(row.id)}
              className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-(--sw-accent-glow)"
            >
              <span
                aria-hidden
                className={`size-4 shrink-0 rounded-full border-2 ${on ? 'border-(--sw-accent-glow) bg-(--sw-accent-glow)' : 'border-(--sw-night-muted)'}`}
              />
              <span className="min-w-0">
                <span className="block text-base font-semibold">{row.title}</span>
                <span className="block text-xs text-(--sw-night-muted)">{row.detail}</span>
              </span>
            </button>
            <button
              type="button"
              data-testid={IDS.tryVoice}
              aria-label={`Try ${row.title}`}
              onClick={() => onTry(row.voiceId)}
              className="rounded-full bg-white/10 px-3 py-1 text-xs"
            >
              ▶ Try
            </button>
          </div>
        );
      })}
    </div>
  );
}
