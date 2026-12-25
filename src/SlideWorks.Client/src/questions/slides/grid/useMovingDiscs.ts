import { useLayoutEffect, useRef } from 'react';
import type { Disc } from './geometry';

const MOVE: KeyframeAnimationOptions = { duration: 500, easing: 'ease-out' };

// Glides a disc from where it is seen to its new place when new answers move it, except with reduced motion. The disc
// is drawn at its new place from the start, so a first drawing, a thumbnail, a preview and print show the end state.
// `size` names the plot: a plot that changes size redraws at once.
export function useMovingDiscs(discs: Disc[], size: string) {
  const nodes = useRef(new Map<number, SVGGElement>());
  const drawn = useRef(new Map<number, { x: number; y: number; size: string }>());

  useLayoutEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // An idea with no disc now has no old place: after a new round or a hide, its disc appears where it stands.
    for (const item of drawn.current.keys()) {
      if (!discs.some((disc) => disc.item === item)) drawn.current.delete(item);
    }
    for (const { item, place } of discs) {
      const node = nodes.current.get(item);
      if (node === undefined) continue;
      const before = drawn.current.get(item);
      drawn.current.set(item, { ...place, size });
      if (before === undefined || before.size !== size) continue;
      if (before.x === place.x && before.y === place.y) continue;
      // A disc still moving is seen away from its place: the next move starts from there.
      const now = new DOMMatrixReadOnly(getComputedStyle(node).transform);
      node.getAnimations().forEach((animation) => animation.cancel());
      if (still) continue;
      const from = `translate(${before.x + now.m41 - place.x}px, ${before.y + now.m42 - place.y}px)`;
      node.animate([{ transform: from }, { transform: 'translate(0px, 0px)' }], MOVE);
    }
  });

  return (item: number) => (node: SVGGElement | null) => {
    if (node === null) nodes.current.delete(item);
    else nodes.current.set(item, node);
  };
}
