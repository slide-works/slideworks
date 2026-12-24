// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { PICTURE_KIND_NAMES } from './types';

// The server keeps the 14 names in PictureKinds.Names and the client in PICTURE_KIND_NAMES; they must not drift.
test('the server and the client list the same 14 picture kinds in the same order', () => {
  const source = readFileSync(
    resolve(process.cwd(), '../SlideWorks.WebApi/Features/Images/PictureKinds.cs'),
    'utf8',
  );
  const list = /Names \{ get; \} =\s*\[([^\]]*)\]/.exec(source)![1]!;
  const server = [...list.matchAll(/"([^"]+)"/g)].map((match) => match[1]);

  expect(server).toHaveLength(14);
  expect(server).toEqual([...PICTURE_KIND_NAMES]);
});
