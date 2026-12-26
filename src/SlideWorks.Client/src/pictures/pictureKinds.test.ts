// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { KINDS } from './kinds';
import { PICTURE_KIND_NAMES } from './types';

// The server keeps the 17 names in PictureKinds.Names and the client in PICTURE_KIND_NAMES; they must not drift.
test('the server and the client list the same 17 picture kinds in the same order', () => {
  const source = readFileSync(
    resolve(process.cwd(), '../SlideWorks.WebApi/Features/Images/PictureKinds.cs'),
    'utf8',
  );
  const list = /Names \{ get; \} =\s*\[([^\]]*)\]/.exec(source)![1]!;
  const server = [...list.matchAll(/"([^"]+)"/g)].map((match) => match[1]);

  expect(server).toHaveLength(17);
  expect(server).toEqual([...PICTURE_KIND_NAMES]);
});

test('every kind loads through KINDS under its own name', async () => {
  const loaded = await Promise.all(
    PICTURE_KIND_NAMES.map(async (name) => (await KINDS[name]()).kind.name),
  );

  expect(loaded).toHaveLength(17);
  expect(loaded).toEqual([...PICTURE_KIND_NAMES]);
});
