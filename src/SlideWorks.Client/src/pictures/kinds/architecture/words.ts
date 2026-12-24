import type { ArchitectureData } from './types';

// The diagram in words, for a reader who cannot see it: its groups, each card with its group, and each arrow with its
// direction and label. Not drawn.
export function inWords(data: ArchitectureData): string {
  const groups = data.groups ?? [];
  const label = new Map(data.nodes.map((n) => [n.id, n.label]));
  const parts = [
    `A diagram of ${data.nodes.length} boxes and ${data.edges.length} ${data.edges.length === 1 ? 'arrow' : 'arrows'}, laid out ${data.direction === 'down' ? 'from top to bottom' : 'from left to right'}.`,
    ...groups.map((g) => {
      const inside = data.nodes.filter((n) => n.group === g.id).map((n) => n.label);
      return `Group ${g.label} holds ${inside.join(', ')}.`;
    }),
    ...data.nodes.map((n) => {
      const where =
        n.group === undefined ? '' : ` in ${groups.find((g) => g.id === n.group)?.label}`;
      return `Box ${n.label}${n.detail === undefined ? '' : `, ${n.detail}`}${where}${n.tone === 'accent' ? ', the one to look at' : n.tone === 'quiet' ? ', only context' : ''}.`;
    }),
    ...data.edges.map(
      (e) =>
        `${label.get(e.from)} ${e.dashed === true ? 'sometimes ' : ''}points to ${label.get(e.to)}${e.label === undefined ? '' : `: ${e.label}`}.`,
    ),
  ];
  return parts.join(' ');
}
