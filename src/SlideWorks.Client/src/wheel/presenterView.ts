// What the presenter's screens say about a wheel (C9), so the presenter window and the remote can't differ. Pure: the
// caller says whether it is spinning. English only, as the presenter's screens are.
import type { SlideWheel, Wheel, WheelRequest } from './types';

export type WheelViewInput = {
  // Missing until the presentation is joined.
  wheel?: Wheel | null;
  // The entries of the slide on screen, in list order.
  entries: readonly string[];
  // From useSpin.
  spinning: boolean;
  connected: boolean;
};

export type WheelButton = WheelRequest & { label: string; enabled: boolean };

export type WheelTick = {
  index: number;
  label: string;
  // `off` was switched off by hand and is drawn struck out. `picked` came off by being picked.
  state: 'on' | 'justPicked' | 'picked' | 'off';
  enabled: boolean;
  // What a press sends. The pick that just landed is not a button and has none.
  press?: WheelRequest;
};

export type WheelView = {
  // The slide these words are for: empty until joined.
  key: string;
  chip: string;
  count: string;
  big: string;
  // The one line of the remote's strip.
  strip: string;
  note: string;
  buttons: WheelButton[];
  // For the presenter window, and for the remote's list (D15).
  ticks: WheelTick[];
};

// A longer entry can be a topic, so a button says "it".
const LONGEST_NAMED = 20;

// What Next is called when it is a step of a slide: "reveal k of n", except on a slide with a wheel, where it spins.
// With a pick already there (the presenter went back to step 0) it shows that result again, and neither tells the name.
// A wheel that can't spin only takes the step.
export function stepWords(
  slide: { steps: number; wheel?: SlideWheel } | undefined,
  step: number,
  wheel: Pick<Wheel, 'last' | 'canSpin'> | null | undefined,
): string {
  if (!slide?.wheel) return `reveal ${step} of ${slide?.steps ?? step}`;
  if (wheel?.last) return 'show the result';
  return wheel && !wheel.canSpin ? 'nothing to spin' : 'spin the wheel';
}

const grouped = new Intl.NumberFormat('en');

const named = (name: string) => ([...name].length > LONGEST_NAMED ? 'it' : name);

type Words = Pick<WheelView, 'chip' | 'big' | 'note' | 'buttons'>;

// The words while connected.
function wordsOf({ wheel, entries, spinning }: WheelViewInput, key: string): Words {
  const spin = (label: string, enabled: boolean): WheelButton => ({
    command: 'spin',
    key,
    label,
    enabled,
  });
  const ready = { chip: 'Ready', big: 'Not spun yet' };

  if (!wheel) return { ...ready, note: 'W spins', buttons: [spin('Spin', false)] };

  if (spinning) {
    return {
      chip: 'Spinning',
      big: '…',
      note: 'You see the name when the room does',
      buttons: [spin('Spin', false)],
    };
  }

  const { last, off, on, stays, canSpin } = wheel;
  const putAllBack: WheelButton[] =
    off.length > 0 || last ? [{ command: 'reset', key, label: 'Put all back', enabled: true }] : [];
  const stuck = [spin('Spin', false), ...putAllBack];

  if (on === 0) return { ...ready, note: 'Put some back to spin', buttons: stuck };

  if (!canSpin) {
    // The slide's entries can be newer than the wheel's state, so the last pick is named as it was picked.
    const only = last?.name ?? entries.find((_, index) => !off.includes(index));
    return {
      chip: 'One left',
      big: last?.name ?? ready.big,
      note:
        only === undefined
          ? 'Put some back to spin'
          : `Only ${only} is left, so there is nothing to spin`,
      buttons: stuck,
    };
  }

  if (!last) return { ...ready, note: 'W spins', buttons: [spin('Spin', true), ...putAllBack] };

  // Take off sends no index: the server takes off the last pick, wherever its entry is by now.
  const keeping: WheelButton = stays
    ? { command: 'takeOff', key, label: `Take ${named(last.name)} off`, enabled: true }
    : {
        command: 'keepIn',
        key,
        index: last.index,
        label: `Keep ${named(last.name)} in`,
        enabled: true,
      };
  return {
    chip: 'Landed',
    big: last.name,
    note: `W spins · ${last.name} ${stays ? 'stays on the wheel' : 'comes off at the next spin'}`,
    buttons: [spin('Spin again', true), keeping, ...putAllBack],
  };
}

function tickOf(
  { wheel, spinning, connected }: WheelViewInput,
  key: string,
  name: string,
  index: number,
): WheelTick {
  const enabled = wheel != null && connected && !spinning;
  const putBack: WheelRequest = { command: 'putBack', key, index };
  if (wheel?.picked?.includes(index)) {
    return { index, label: `${name} · picked`, state: 'picked', enabled, press: putBack };
  }
  if (wheel?.off.includes(index)) {
    return { index, label: name, state: 'off', enabled, press: putBack };
  }
  // While it turns, the one being picked reads like any other.
  if (!spinning && wheel?.last?.index === index) {
    return { index, label: `${name} · just picked`, state: 'justPicked', enabled: false };
  }
  return {
    index,
    label: `✓ ${name}`,
    state: 'on',
    enabled,
    press: { command: 'takeOff', key, index },
  };
}

export function wheelView(input: WheelViewInput): WheelView {
  const { wheel, entries, spinning, connected } = input;
  const key = wheel?.key ?? '';
  const on = grouped.format(wheel ? wheel.on : entries.length);
  const total = grouped.format(wheel ? wheel.total : entries.length);
  const words = wordsOf(input, key);
  const onStrip = spinning ? 'Spinning' : words.big === 'Not spun yet' ? `${on} on it` : words.big;

  return {
    ...words,
    ...(!connected && {
      chip: 'Offline',
      note: 'Reconnecting. Spin waits until it is back.',
      buttons: words.buttons.map((button) => ({ ...button, enabled: false })),
    }),
    key,
    count: `${on} of ${total} on the wheel`,
    strip: `Wheel · ${onStrip}`,
    ticks: entries.map((name, index) => tickOf(input, key, name, index)),
  };
}
