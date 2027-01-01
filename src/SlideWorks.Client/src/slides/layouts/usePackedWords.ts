import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import type { CloudWord } from '../../openResponses/types';
import { packWords, WORD_WEIGHT, type PackedWord, type Spot, type SpriteCache } from './packWords';

// How a word cloud is drawn, shared by the word-cloud slide and a quick word cloud over a slide (SW-619).

type Size = { width: number; height: number };

// The body's size in layout px, which the player's scaling doesn't change; null until it has one.
export function useBoxSize(ref: RefObject<HTMLElement | null>): Size | null {
  const [size, setSize] = useState<Size | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const observer = new ResizeObserver(() => {
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      if (width === 0 || height === 0) return;
      setSize((was) => (was?.width === width && was.height === height ? was : { width, height }));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

// Packs the words into the box once the heading font has loaded, so the masks are cut from the face the words are drawn
// in. Each pack starts every word from where the last one put it.
export function usePackedWords(
  ref: RefObject<HTMLElement | null>,
  size: Size | null,
  words: readonly CloudWord[],
  turn: boolean,
): { packed: PackedWord[]; settled: boolean; failed: boolean } {
  const [packed, setPacked] = useState<PackedWord[]>([]);
  const [placed, setPlaced] = useState<readonly CloudWord[] | null>(null);
  const [failed, setFailed] = useState(false);
  const spots = useRef(new Map<string, Spot>());
  const sprites = useRef<SpriteCache>(new Map());
  useEffect(() => {
    const element = ref.current;
    if (element === null || size === null || words.length === 0) return;
    let active = true;
    const font = getComputedStyle(element).fontFamily;
    void document.fonts
      .load(`${WORD_WEIGHT} 100px ${font}`)
      .catch(() => undefined)
      .then(() => {
        if (!active) return;
        try {
          const next = packWords(words, size, { font }, turn, spots.current, sprites.current);
          spots.current = new Map(next.map((word) => [word.text, { x: word.x, y: word.y }]));
          setPacked(next);
          setFailed(false);
        } catch {
          // A cloud that cannot pack is settled with no words; data-pack-error lets the print page fail the render.
          setPacked([]);
          setFailed(true);
        }
        setPlaced(words);
      });
    return () => {
      active = false;
    };
  }, [ref, size, words, turn]);
  return {
    packed: words.length === 0 ? [] : packed,
    settled: words.length === 0 || placed === words,
    failed: words.length > 0 && failed,
  };
}

export function wordStyle(word: PackedWord): CSSProperties {
  return {
    fill: word.ink,
    fontFamily: 'var(--sw-font-head)',
    fontWeight: WORD_WEIGHT,
    fontSize: word.size,
  };
}
