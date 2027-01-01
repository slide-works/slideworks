import type { WheelTick } from '../presenterView';
import type { WheelRequest } from '../types';
import { WHEEL_PANEL_TEST_IDS as IDS } from './testIds';
import { wheelButtonId } from './useWheelCommands';

type Props = {
  ticks: readonly WheelTick[];
  // From useWheelCommands.
  busy: readonly string[];
  onPress(request: WheelRequest): void;
  // True on the phone remote, where a name mustn't move under a finger.
  keepMarkRoom?: boolean;
};

const TICK =
  'inline-flex min-h-[30px] max-w-full min-w-0 items-center rounded-2xl border px-2.5 py-1 text-left text-xs wrap-anywhere pointer-coarse:min-h-11 pointer-coarse:min-w-11';
const BUTTON =
  'cursor-pointer hover:border-[#5b7cff] focus-visible:outline-2 focus-visible:outline-[#93a8ff] aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:border-transparent aria-busy:cursor-progress aria-busy:opacity-70';

// The words say the state; the look only helps.
const TONES: Readonly<Record<WheelTick['state'], string>> = {
  on: 'border-transparent bg-[#22304f] text-[#dbe4ff]',
  justPicked: 'border-[#4ade80]/60 bg-[#4ade80]/15 text-[#86efac]',
  picked: 'border-[#334155] text-[#94a3b8]',
  off: 'border-[#334155] text-[#94a3b8] line-through',
};

// With keepMarkRoom, a name that is off keeps the room of its "✓ ", so taking it off doesn't move the names after it.
// The mark is drawn by CSS and never shown, so it is in no text and no accessible name.
const MARK_ROOM = 'before:invisible before:content-[attr(data-mark)]';

// One tick per entry, in list order (SW-623 C9): a press takes an entry off the wheel or puts it back. A tick's
// data-button says which entry it is, for a screen that hands focus back.
export function WheelTicks({ ticks, busy, onPress, keepMarkRoom }: Props) {
  return (
    <ul data-testid={IDS.ticks} className="flex flex-wrap gap-1.5">
      {ticks.map(({ index, label, state, enabled, press }) => {
        const words = (
          <span data-mark="✓ " className={keepMarkRoom && state !== 'on' ? MARK_ROOM : undefined}>
            {label}
          </span>
        );
        return (
          <li key={index} className="flex max-w-full min-w-0">
            {press ? (
              <button
                type="button"
                data-testid={IDS.tick}
                data-button={`tick-${index}`}
                aria-pressed={state === 'on'}
                aria-disabled={!enabled || undefined}
                aria-busy={busy.includes(wheelButtonId(press)) || undefined}
                className={`${TICK} ${BUTTON} ${TONES[state]}`}
                onClick={() => {
                  if (enabled) onPress(press);
                }}
              >
                {words}
              </button>
            ) : (
              <span data-testid={IDS.tick} className={`${TICK} ${TONES[state]}`}>
                {words}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
