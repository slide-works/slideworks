// The box holds no more than a name can: 20 characters as people count them and 80 UTF-16 units (C8). An input's
// maxLength counts units only, so it would cut a Thai name short. The other naming rules are the server's.
const MAX_CHARACTERS = 20;
const MAX_UNITS = 80;

const characters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

export function clipName(typed: string): string {
  let name = '';
  let count = 0;
  for (const { segment } of characters.segment(typed)) {
    if (count === MAX_CHARACTERS || name.length + segment.length > MAX_UNITS) break;
    name += segment;
    count += 1;
  }
  return name;
}
