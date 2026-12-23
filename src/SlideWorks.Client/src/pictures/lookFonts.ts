import type { LookView } from '../api/types';
import { addFontFaces, withinFontLimit } from '../look/fontsSettled';

// The weights drawings set text in: tokens.css imports these files, and a face downloads only when text first uses it.
// The heading's own weight is added to the heading's. The code font's are CodeWindow's and the api picture's.
const BODY_WEIGHTS = [400, 500, 600, 700];
const HEAD_WEIGHTS = [600, 700, 800];
const CODE_FAMILY = 'JetBrains Mono';
const CODE_WEIGHTS = [400, 500, 700];

// A face's file is split by script (Latin, Latin extended, Cyrillic, ...), and the browser fetches only the files whose
// range holds a character it is asked about. Asking with Latin text fetches the Latin files only; a drawing that shows
// another script fetches its file when it draws, and the page waits for the fonts again after the drawing has settled.
const LATIN = 'Aa0';

const request = (family: string, weight: number) =>
  document.fonts.load(`${weight} 16px ${JSON.stringify(family)}`, LATIN).catch(() => undefined);

// Loads the look's body, heading and code families in the weights drawings use, before a kind draws, so what it measures
// at its first draw is measured in them. A template's own files (the look's fonts) are added first, so the same request
// finds them; built-in families are already declared by tokens.css. Inside the shared font limit: a file that never
// answers does not hang the page. Never rejects.
export function lookFontsLoaded(look: LookView): Promise<void> {
  const { type } = look.template;
  return withinFontLimit(
    addFontFaces(look.fonts).then(() =>
      Promise.all([
        ...BODY_WEIGHTS.map((weight) => request(type.body, weight)),
        ...[...HEAD_WEIGHTS, type.headWeight].map((weight) => request(type.head, weight)),
        ...CODE_WEIGHTS.map((weight) => request(CODE_FAMILY, weight)),
        ...look.fonts.map((font) => request(font.family, font.weight)),
      ]),
    ),
  );
}
