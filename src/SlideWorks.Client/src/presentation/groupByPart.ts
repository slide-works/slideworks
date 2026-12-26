import type { PresenterSlide, PresenterView } from '../api/types';

export type PartGroup = { part: number | null; heading: string | null; slides: PresenterSlide[] };

// Consecutive slides of the same part form one group, in deck order. In a deck with parts, the slides before the first
// one are the Opening and those after the last the Close; other slides with no part have no heading.
export function groupByPart(view: PresenterView): PartGroup[] {
  const groups: PartGroup[] = [];
  for (const slide of view.slides) {
    const last = groups[groups.length - 1];
    if (last && last.part === slide.part) last.slides.push(slide);
    else
      groups.push({
        part: slide.part,
        heading: slide.part === null ? null : (view.parts[slide.part - 1]?.name ?? null),
        slides: [slide],
      });
  }
  if (groups.some((group) => group.part !== null)) {
    const first = groups[0];
    const last = groups[groups.length - 1];
    if (first.part === null) first.heading = 'Opening';
    if (last.part === null) last.heading = 'Close';
  }
  return groups;
}
