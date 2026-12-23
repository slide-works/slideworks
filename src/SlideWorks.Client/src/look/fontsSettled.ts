import type { LookFont } from '../api/look';

// The faces a page has added to document.fonts, keyed by family, weight, style and url, each with the promise that
// settles when its file has loaded or failed. A page of forty frames adds each file once. A face that failed is
// dropped from document.fonts, so the text falls back to the built-in stack, and its key is dropped here too, so a
// later mount or fontsSettled call may try the file again.
const faces = new Map<string, Promise<void>>();

const keyOf = (font: LookFont) => `${font.family}|${font.weight}|${font.style}|${font.url}`;

function addFace(font: LookFont): Promise<void> {
  const key = keyOf(font);
  const known = faces.get(key);
  if (known) return known;
  let settled: Promise<void>;
  try {
    const face = new FontFace(font.family, `url(${JSON.stringify(font.url)})`, {
      weight: String(font.weight),
      style: font.style,
    });
    document.fonts.add(face);
    settled = face.load().then(
      () => undefined,
      () => {
        document.fonts.delete(face);
        faces.delete(key);
      },
    );
  } catch {
    settled = Promise.resolve();
  }
  faces.set(key, settled);
  return settled;
}

// Adds a face for each font that this page has not added yet, and resolves once each has loaded or failed. Never rejects.
export function addFontFaces(fonts: readonly LookFont[]): Promise<void> {
  return Promise.all(fonts.map(addFace)).then(() => undefined);
}

// How long any wait for fonts may take (SW-1630): a file that never answers must not hang a page. After this the page
// carries on with the faces that have loaded, and the rest are drawn in the fallback.
export const FONT_WAIT_MS = 10_000;

// Resolves when `work` settles or after FONT_WAIT_MS, whichever comes first. Never rejects.
export function withinFontLimit(work: Promise<unknown>): Promise<void> {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, FONT_WAIT_MS);
    const finish = () => {
      clearTimeout(timer);
      resolve();
    };
    work.then(finish, finish);
  });
}

// The code font's weights (tokens.css, --sw-font-code). A face downloads when text first uses it, so a drawing that
// sets text in it asks for the weights before it says it has finished.
const CODE_FONT_WEIGHTS = [400, 500, 700];

export function codeFontLoaded(): Promise<void> {
  return withinFontLimit(
    Promise.all(
      CODE_FONT_WEIGHTS.map((weight) =>
        document.fonts.load(`${weight} 16px "JetBrains Mono"`).catch(() => undefined),
      ),
    ),
  );
}

// Settles when every face of the look has loaded or failed, then when the document's fonts are ready, or after
// FONT_WAIT_MS. A render waits on it before it signals ready. It never rejects: a face that fails or never answers does
// not hold the render up.
export function fontsSettled(look?: { fonts: readonly LookFont[] }): Promise<void> {
  return withinFontLimit(allFontsSettled(look));
}

async function allFontsSettled(look?: { fonts: readonly LookFont[] }): Promise<void> {
  const fonts = look?.fonts ?? [];
  await addFontFaces(fonts);
  await Promise.all(
    fonts.map((font) =>
      document.fonts
        .load(`${font.style} ${font.weight} 16px ${JSON.stringify(font.family)}`)
        .catch(() => undefined),
    ),
  );
  // A code window marks itself: its font loads with the others, so the lines are measured in it.
  if (document.querySelector('[data-code-font]')) await codeFontLoaded();
  await document.fonts.ready.catch(() => undefined);
}
