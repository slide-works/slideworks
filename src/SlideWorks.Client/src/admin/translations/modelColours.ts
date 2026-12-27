import type { AdminModelCard } from './types';

// One colour per model, by its place in the view's list: the card's edge, the pair map's cells and Try it's answers.
const COLOURS = [
  {
    edge: 'border-l-accent',
    solid: 'border-accent bg-accent',
    soft: 'border-accent-soft bg-accent-soft',
  },
  {
    edge: 'border-l-violet',
    solid: 'border-violet bg-violet',
    soft: 'border-violet-soft bg-violet-soft',
  },
  { edge: 'border-l-teal', solid: 'border-teal bg-teal', soft: 'border-teal-soft bg-teal-soft' },
  {
    edge: 'border-l-ink-muted',
    solid: 'border-ink-muted bg-ink-muted',
    soft: 'border-edge-strong bg-edge-strong',
  },
];

export type ModelColour = (typeof COLOURS)[number];

export function modelColour(
  models: Pick<AdminModelCard, 'id'>[],
  id: string | null,
): ModelColour | undefined {
  const at = models.findIndex((model) => model.id === id);
  return at < 0 ? undefined : COLOURS[at % COLOURS.length];
}

// The letter on a model's override cells, unique per model since colours repeat: its first, or that and the first later
// character of its name that no earlier model has taken, or that and its place in the list.
export function modelLetters(models: Pick<AdminModelCard, 'id' | 'displayName'>[]) {
  const letters = new Map<string, string>();
  const taken = new Set<string>();
  models.forEach(({ id, displayName }, at) => {
    const [first, ...rest] = [...displayName.replaceAll(/\s/g, '')];
    const head = first.toUpperCase();
    const letter =
      [head, ...rest.map((next) => head + next)].find((one) => !taken.has(one)) ??
      `${head}${at + 1}`;
    letters.set(id, letter);
    taken.add(letter);
  });
  return letters;
}
