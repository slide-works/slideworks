import iconsJson from '@contracts/icons.json' with { type: 'json' };

// A rule: reads one value at a path, reports every problem it finds through the checker, and returns the value when it
// is valid. `Optional` marks a key that may be missing from its object.
export type Rule<T, Optional extends boolean = false> = {
  readonly optional: Optional;
  // True when a null is a value of its own and not an absent field.
  readonly nullable?: true;
  read(value: unknown, path: string): T | undefined;
};
type Shape = Record<string, Rule<unknown, boolean>>;
type Read<R> = R extends Rule<infer T, boolean> ? T : never;
type Made<S extends Shape> = {
  [K in keyof S as S[K] extends Rule<unknown, true> ? never : K]: Read<S[K]>;
} & {
  [K in keyof S as S[K] extends Rule<unknown, true> ? K : never]?: Read<S[K]>;
};

// The data rules of a picture (C5). The words match the server's slot validation, so an agent reads the same refusal
// from both. Every problem is collected as "data.rows[2].label: at most 24 characters".
export type Checker = {
  // Every problem found so far, in order.
  readonly errors: readonly string[];
  // False once any problem has been reported.
  ok(): boolean;
  // Runs a rule on the picture's data, whose path is "data".
  run<T>(rule: Rule<T, boolean>, data: unknown): T | undefined;
  // A rule across fields, such as an unknown reference. Takes the full path, "data.request".
  fail(path: string, message: string): void;
  object<S extends Shape>(shape: S): Rule<Made<S>>;
  text(max: number, options?: { lines?: boolean }): Rule<string>;
  number(min?: number, max?: number): Rule<number>;
  whole(min: number, max: number): Rule<number>;
  bool: Rule<boolean>;
  oneOf<const W extends readonly string[]>(words: W): Rule<W[number]>;
  list<T>(min: number, max: number, item: Rule<T, boolean>): Rule<T[]>;
  nullable<T>(rule: Rule<T, boolean>): Rule<T | null>;
  optional<T>(rule: Rule<T, boolean>): Rule<T | undefined, true>;
  // A plain file name of a picture the agent gives beside the data: no folder, png, jpg, jpeg or webp. The field that
  // holds it must be called `image`, at any depth: the page and draw.mjs collect the values of fields with that name
  // and nothing else, so `before: c.image` would pass the check and draw a broken picture.
  image: Rule<string>;
  // The name of an icon in contracts/icons.json.
  icon: Rule<string>;
};

const IMAGE_NAME = /^[^/\\]+\.(png|jpe?g|webp)$/i;
const ICONS = new Set<string>(iconsJson.icons.map((icon) => icon.name));
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// Input echoed back in an error, as the server does it (EchoText): cut to 40 UTF-16 characters and then "…", with line
// breaks, control, line-separator and bidi formatting characters escaped, so every error stays one short line.
const ECHO_LENGTH = 40;
const escaped = (character: string) => {
  const code = character.charCodeAt(0);
  if (character === '\n') return '\\n';
  if (character === '\r') return '\\r';
  if (character === '\t') return '\\t';
  const special =
    code < 0x20 ||
    (code >= 0x7f && code <= 0x9f) ||
    code === 0x2028 ||
    code === 0x2029 ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069);
  return special ? `\\u${code.toString(16).padStart(4, '0')}` : character;
};
const echo = (text: string) => {
  const cut = text.length > ECHO_LENGTH;
  const high = (code: number) => code >= 0xd800 && code <= 0xdbff;
  const end =
    cut && high(text.charCodeAt(ECHO_LENGTH - 1))
      ? ECHO_LENGTH - 1
      : Math.min(text.length, ECHO_LENGTH);
  const kept = Array.from(text.slice(0, end), escaped).join('');
  return cut ? `${kept}…` : kept;
};

// Up to five icon names near the given one, as the server suggests them (IconSlot.NearNames): within two edits, or
// sharing its start; the nearest first, then by name.
const NEAR_DISTANCE = 2;
const MAX_NEAR_NAMES = 5;
const MAX_COMPARED_LENGTH = 32;
const ICON_NAMES = [...ICONS];

function edits(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++)
      current[j] = Math.min(
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
        Math.min(previous[j]!, current[j - 1]!) + 1,
      );
    previous = current;
  }
  return previous[b.length]!;
}

function nearIcons(name: string): string[] {
  if (name.length === 0 || name.length > MAX_COMPARED_LENGTH) return [];
  const lowered = name.toLowerCase();
  return ICON_NAMES.map((candidate) => {
    const sharesStart =
      lowered.length >= 3 && (candidate.startsWith(lowered) || lowered.startsWith(candidate));
    const distance = edits(lowered, candidate);
    return { candidate, distance: sharesStart ? Math.min(distance, 1) : distance };
  })
    .filter((near) => near.distance <= NEAR_DISTANCE)
    .sort(
      (x, y) =>
        x.distance - y.distance ||
        (x.candidate < y.candidate ? -1 : x.candidate > y.candidate ? 1 : 0),
    )
    .slice(0, MAX_NEAR_NAMES)
    .map((near) => near.candidate);
}

export function createChecker(): Checker {
  const errors: string[] = [];
  const fail = (path: string, message: string) => void errors.push(`${path}: ${message}`);
  // A problem as the result of a rule that could not read its value.
  const bad = (path: string, message: string): undefined => {
    fail(path, message);
    return undefined;
  };
  const rule = <T, O extends boolean = false>(
    read: (value: unknown, path: string) => T | undefined,
    optional?: O,
    nullable?: true,
  ): Rule<T, O> => ({ optional: (optional ?? false) as O, read, ...(nullable && { nullable }) });

  const text = (max: number, options?: { lines?: boolean }) =>
    rule<string>((value, path) => {
      const lines = options?.lines === true;
      if (typeof value !== 'string') return bad(path, 'expected text');
      // As the server: only whitespace and invisible formatting characters (zero-width, joiners) is empty.
      if ([...value].every((c) => /[\s\p{Cf}]/u.test(c))) return bad(path, 'must not be empty');
      if (/[\r\u2028\u2029]/.test(value) || (!lines && value.includes('\n')))
        return bad(path, lines ? 'use \\n for a line break' : 'line breaks are not allowed here');
      // eslint-disable-next-line no-control-regex
      if (/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/.test(value))
        return bad(path, 'control characters are not allowed');
      const length = [...graphemes.segment(value)].length;
      if (length > max) return bad(path, `at most ${max} characters (got ${length})`);
      return value;
    });

  const number = (min = -Infinity, max = Infinity, whole = false) =>
    rule<number>((value, path) => {
      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        (whole && !Number.isInteger(value))
      )
        return bad(path, `expected ${whole ? 'a whole number' : 'a number'}`);
      if (value < min) return bad(path, `at least ${min}`);
      if (value > max) return bad(path, `at most ${max}`);
      return value;
    });

  const items = (count: number) => (count === 1 ? '1 item' : `${count} items`);

  return {
    errors,
    ok: () => errors.length === 0,
    fail,
    run(r, data) {
      const before = errors.length;
      const value = r.read(data, 'data');
      return errors.length > before ? undefined : value;
    },
    object<S extends Shape>(shape: S) {
      return rule<Made<S>>((value, path) => {
        if (!isObject(value)) return bad(path, 'expected an object');
        const before = errors.length;
        for (const name of Object.keys(value))
          if (!Object.hasOwn(shape, name)) fail(`${path}.${echo(name)}`, 'unknown field');
        const made: Record<string, unknown> = {};
        for (const [name, field] of Object.entries(shape)) {
          // As the server reads it, a null is an absent field, unless the rule takes null as a value.
          const given = value[name];
          if (given === undefined || (given === null && !field.nullable)) {
            if (!field.optional) fail(`${path}.${name}`, 'required');
            continue;
          }
          made[name] = field.read(value[name], `${path}.${name}`);
        }
        return errors.length > before ? undefined : (made as Made<S>);
      });
    },
    text,
    number: (min, max) => number(min, max),
    whole: (min, max) => number(min, max, true),
    bool: rule<boolean>((value, path) =>
      typeof value === 'boolean' ? value : bad(path, 'expected true or false'),
    ),
    oneOf: <const W extends readonly string[]>(words: W) =>
      rule<W[number]>((value, path) => {
        const expected = `one of ${words.map((word) => `'${word}'`).join(', ')}`;
        if (typeof value !== 'string') return bad(path, `expected ${expected}`);
        if (!words.includes(value)) return bad(path, `expected ${expected} (got '${echo(value)}')`);
        return value;
      }),
    list: <T>(min: number, max: number, item: Rule<T, boolean>) =>
      rule<T[]>((value, path) => {
        if (!Array.isArray(value)) return bad(path, 'expected a list');
        // A short list still has its items checked; an oversized one is not walked, as on the server.
        if (value.length > max) return bad(path, `at most ${items(max)}`);
        if (value.length < min) fail(path, `at least ${items(min)}`);
        const before = errors.length;
        const made = value.map((entry, index) => item.read(entry, `${path}[${index}]`));
        return errors.length > before ? undefined : (made as T[]);
      }),
    nullable: <T>(inner: Rule<T, boolean>) =>
      rule<T | null>(
        (value, path) => (value === null ? null : inner.read(value, path)),
        false,
        true,
      ),
    optional: <T>(inner: Rule<T, boolean>) =>
      rule<T | undefined, true>((value, path) => inner.read(value, path), true, inner.nullable),
    image: rule<string>((value, path) => {
      if (typeof value !== 'string' || !IMAGE_NAME.test(value))
        return bad(path, 'expected an image file name (png, jpg, jpeg or webp, no folder)');
      return value;
    }),
    icon: rule<string>((value, path) => {
      if (typeof value !== 'string') return bad(path, 'expected the name of an icon');
      if (!ICONS.has(value)) {
        const near = nearIcons(value);
        const hint =
          near.length === 0 ? '' : `; did you mean ${near.map((name) => `'${name}'`).join(', ')}?`;
        return bad(path, `unknown icon '${echo(value)}'${hint}`);
      }
      return value;
    }),
  };
}
