// What the prompt of a new playbook starts as: an outline of headings to fill in, not a blank box.
export const PROMPT_STARTER = `## Who it's for

…who will watch it, and what they need from it.

## Gather

- Use the … MCP to get …

## Build

1. \`title\`: …

## Rules

- …
`;

export const PROMPT_LIMIT = 50_000;
export const PURPOSE_LIMIT = 160;
export const NAME_LIMIT = 80;
export const SHORT_NAME_LIMIT = 40;
export const INPUT_LIMIT = 25;

// The short name a new playbook's name suggests: lowercase letters, digits and hyphens, cut to 40.
export function suggestShortName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, SHORT_NAME_LIMIT)
    .replace(/-+$/, '');
}

export const INPUT_NAME_TEXT =
  'Input names use lowercase letters, digits and underscores, and each name is used once.';

export const INPUT_NAME_LIMIT = 32;
export const INPUT_LIMITS_TEXT = 'Descriptions are up to 200 characters and examples up to 120.';

// Every row whose name is not lowercase letters, digits and underscores (up to 32), or repeats an earlier one; a row still
// empty is left alone (Save is held back for it separately).
export function badInputRows(inputs: { name: string }[]): number[] {
  const seen = new Set<string>();
  const bad: number[] = [];
  for (const [index, { name }] of inputs.entries()) {
    if (name === '') continue;
    if (!/^[a-z0-9_]+$/.test(name) || name.length > INPUT_NAME_LIMIT || seen.has(name))
      bad.push(index);
    seen.add(name);
  }
  return bad;
}

// The first bad row, or null when every name is fine.
export function badInputName(inputs: { name: string }[]): number | null {
  return badInputRows(inputs)[0] ?? null;
}
