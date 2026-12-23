import type { SequenceData } from './types';

const labelOf = (data: SequenceData, id: string) =>
  data.actors.find((a) => a.id === id)?.label ?? id;

// The data in words, in order: every message with who sends it, who gets it, its kind and whether it is highlighted.
export function inWords(data: SequenceData): string {
  const actors = data.actors.map((a) => a.label).join(', ');
  const messages = data.messages.map((m, i) => {
    const kind = m.kind ?? 'call';
    const self = m.from === m.to ? ' (to itself)' : '';
    return `Message ${i + 1}: from ${labelOf(data, m.from)} to ${labelOf(data, m.to)}${self}, ${kind}${m.highlight === true ? ', highlighted' : ''}: ${m.text}.`;
  });
  return `Sequence of ${data.messages.length} ${data.messages.length === 1 ? 'message' : 'messages'} between ${data.actors.length} actors: ${actors}. ${messages.join(' ')}`;
}
