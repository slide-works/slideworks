// Spec support: the sample in a kind's guide, so the guide cannot drift from what is checked and drawn.
interface Fs {
  readFileSync(path: string | URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

export function sampleOf(kind: string): {
  kind: string;
  slot: string;
  surface: string;
  data: Record<string, unknown>;
} {
  const guide = fs.readFileSync(
    new URL(`../../../../../contracts/pictures/${kind}.md`, import.meta.url),
    'utf8',
  );
  return JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]!) as never;
}
