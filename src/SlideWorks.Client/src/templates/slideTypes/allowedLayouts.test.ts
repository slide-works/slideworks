// @vitest-environment node
import catalogue from '@contracts/layout-catalogue.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { LAYOUT_NAMES } from '../../slides/slots';
import { allowedLayouts, EVERY_TEMPLATE } from './allowedLayouts';
import { SLIDE_SAMPLES } from './samples';

// The client has no Node types, hence getBuiltinModule.
interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');

const serverTemplate = fs.readFileSync(
  new URL('../../../../SlideWorks.Core/Look/Template.cs', import.meta.url),
  'utf8',
);

describe('the layouts a template allows', () => {
  it("lets the live room's layouts through, as the server does", () => {
    const listed = /EveryTemplate = \[([^\]]*)\]/.exec(serverTemplate)?.[1];
    const names = (listed ?? '')
      .split(',')
      .map((entry) => entry.trim().replace('JoinLayout.NAME', '"join"').replaceAll('"', ''));

    expect([...EVERY_TEMPLATE]).toEqual(names);
  });

  it('gives the listed layouts in catalogue order, with the live ones', () => {
    expect(allowedLayouts(['bullets', 'title', 'my-own'])).toEqual([
      'title',
      'bullets',
      ...LAYOUT_NAMES.filter((name) => EVERY_TEMPLATE.includes(name)),
    ]);
  });

  it('gives only the live layouts for an empty list', () => {
    expect(allowedLayouts([])).toEqual([...EVERY_TEMPLATE]);
  });
});

describe('the sample slides', () => {
  it('have one for every layout in the catalogue', () => {
    const missing = catalogue.layouts
      .map((layout) => layout.name)
      .filter((name) => !Object.hasOwn(SLIDE_SAMPLES, name));

    expect(missing, 'add a sample to templates/slideTypes/samples.ts').toEqual([]);
  });

  it('give every required slot of the catalogue', () => {
    const missing = catalogue.layouts.flatMap((layout) => {
      const sample: object = SLIDE_SAMPLES[layout.name as keyof typeof SLIDE_SAMPLES] ?? {};
      return layout.slots
        .filter((slot) => slot.required && !Object.hasOwn(sample, slot.name))
        .map((slot) => `${layout.name}.${slot.name}`);
    });

    expect(missing).toEqual([]);
  });
});
