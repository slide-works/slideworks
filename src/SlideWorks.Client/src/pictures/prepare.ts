import sizes from '@contracts/picture-sizes.json' with { type: 'json' };
import type { LookView } from '../api/types';
import { createChecker } from './check';
import { reasonOf } from './reason';
import { KINDS, type LoadedKind } from './kinds';
import { PICTURE_KIND_NAMES, type PictureKindName, type PictureTone } from './types';

const SLOTS = Object.keys(sizes) as (keyof typeof sizes)[];
let nextId = 0;
const FILE_KEYS = ['kind', 'slot', 'surface', 'data', 'look'];

export type Prepared = {
  // A new one for every file, so a page can start a drawing afresh.
  id: number;
  kind: LoadedKind;
  data: unknown;
  width: number;
  height: number;
  tone: PictureTone;
  look: LookView;
  imageUrls: Map<string, string>;
};
export type Images = Map<string, string>;
export type State =
  | { phase: 'waiting' }
  | { phase: 'failed'; error: string }
  | { phase: 'drawing'; prepared: Prepared }
  | { phase: 'done'; prepared: Prepared; error?: string };

// The names the data gives to a field called image, at any depth.
function imageNamesIn(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((entry) => imageNamesIn(entry, found));
  else if (typeof value === 'object' && value !== null)
    for (const [key, entry] of Object.entries(value))
      if (key === 'image' && typeof entry === 'string') found.add(entry);
      else imageNamesIn(entry, found);
  return found;
}

// Resolves when the browser can decode the file, false when it cannot.
const decodes = (url: string) => {
  const image = new Image();
  image.src = url;
  return image.decode().then(
    () => true,
    () => false,
  );
};

export const failed = (lines: string[]): State => ({ phase: 'failed', error: lines.join('\n') });

// Reads the agent's file and the images beside it; says what is wrong with them, or what to draw. Makes no request.
export async function prepare(
  file: Pick<File, 'text'>,
  images: Images,
  kinds: Record<PictureKindName, () => Promise<{ kind: LoadedKind }>> = KINDS,
): Promise<State> {
  let written: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(await file.text());
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error();
    written = parsed as Record<string, unknown>;
  } catch {
    return failed(['The picture file is not JSON']);
  }
  const problems: string[] = [];
  for (const key of Object.keys(written))
    if (!FILE_KEYS.includes(key)) problems.push(`${key}: unknown field`);
  const kindName = written.kind;
  if (typeof kindName !== 'string' || !(PICTURE_KIND_NAMES as readonly string[]).includes(kindName))
    problems.push(`kind: no picture called "${String(kindName).slice(0, 30)}"`);
  const slot = written.slot;
  if (typeof slot !== 'string' || !(SLOTS as string[]).includes(slot))
    problems.push(`slot: use one of ${SLOTS.join(', ')}`);
  const surface = written.surface ?? 'light';
  if (surface !== 'light' && surface !== 'dark') problems.push('surface: use "light" or "dark"');
  if (!('data' in written)) problems.push('data: required');
  if (written.look === undefined) problems.push('look: required');
  if (problems.length > 0) return failed(problems);

  const { kind } = await kinds[kindName as PictureKindName]();
  const checker = createChecker();
  // What check returns is what the kind draws: the file's own data is never passed on.
  let checked: unknown;
  try {
    checked = kind.check(written.data, checker);
  } catch (thrown) {
    // What the check had already reported is still true, and still the most useful thing to tell the agent.
    return failed([...checker.errors, `data: ${reasonOf(thrown)}`]);
  }
  if (!checker.ok()) return failed([...checker.errors]);
  if (checked === undefined) return failed(['data: could not be read']);

  const missing = [...imageNamesIn(written.data)].filter((name) => !images.has(name));
  if (missing.length > 0) return failed(missing.map((name) => `images: "${name}" was not given`));
  const unreadable: string[] = [];
  for (const name of imageNamesIn(written.data))
    if (!(await decodes(images.get(name)!))) unreadable.push(`images: "${name}" can't be read`);
  if (unreadable.length > 0) return failed(unreadable);

  const { width, height } = sizes[slot as keyof typeof sizes];
  return {
    phase: 'drawing',
    prepared: {
      id: (nextId += 1),
      kind,
      data: checked,
      width,
      height,
      tone: surface as PictureTone,
      look: written.look as LookView,
      imageUrls: images,
    },
  };
}
