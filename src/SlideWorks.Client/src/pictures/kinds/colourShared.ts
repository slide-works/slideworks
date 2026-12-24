import { nearestPassing } from '../../templates/editor/contrast';

// A colour moved the least that reads at `needed`:1 on every ground given. Nothing is hidden when none can: the colour
// comes back as it was.
export function readable(colour: string, grounds: string[], needed: number): string {
  let current = colour;
  for (const ground of grounds) current = nearestPassing(current, ground, needed) ?? current;
  return current;
}
