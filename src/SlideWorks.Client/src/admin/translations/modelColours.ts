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

// The letter on a model's override cells: its first, or its first two when an earlier model has that one.
export function modelLetters(models: Pick<AdminModelCard, 'id' | 'displayName'>[]) {
  const letters = new Map<string, string>();
  const taken = new Set<string>();
  for (const { id, displayName } of models) {
    const first = displayName.slice(0, 1).toUpperCase();
    letters.set(id, taken.has(first) ? displayName.slice(0, 2) : first);
    taken.add(first);
  }
  return letters;
}
