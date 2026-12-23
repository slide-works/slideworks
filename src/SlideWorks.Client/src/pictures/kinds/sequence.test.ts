// @vitest-environment node
import { describe, expect, it } from 'vitest';
import iconsJson from '@contracts/icons.json' with { type: 'json' };
import { createChecker } from '../check';
import { kind } from './sequence';
import { layoutSequence } from './sequence/layout';
import type { SequenceData } from './sequence/types';
import { inWords } from './sequence/words';

interface Fs {
  readFileSync(path: URL, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');
const guide = fs.readFileSync(
  new URL('../../../../contracts/pictures/sequence.md', import.meta.url),
  'utf8',
);

const valid = {
  actors: [
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B', icon: 'bolt' },
  ],
  messages: [{ from: 'a', to: 'b', text: 'Hello' }],
};

function errorsOf(data: unknown) {
  const c = createChecker();
  const result = kind.check(data, c);
  return { result, errors: c.errors };
}

describe('sequence kind', () => {
  it('check_WhenTheGuideSampleIsChecked_ShouldAcceptIt', () => {
    const sample = /```json\n([\s\S]*?)\n```/.exec(guide)![1]!;
    const file = JSON.parse(sample) as { kind: string; data: unknown };
    expect(file.kind).toBe('sequence');
    expect(errorsOf(file.data).errors).toEqual([]);
  });

  it('check_WhenTheDataIsValid_ShouldReturnIt', () => {
    expect(errorsOf(valid)).toEqual({ result: valid, errors: [] });
  });

  it('check_WhenAMessageNamesAnUnknownActor_ShouldRefuseItAtItsPath', () => {
    const messages = [
      ...Array.from({ length: 3 }, () => valid.messages[0]!),
      { from: 'a', to: 'x', text: 'Lost' },
      { from: 'y', to: 'b', text: 'Lost' },
    ];
    expect(errorsOf({ ...valid, messages }).errors).toEqual([
      'data.messages[3].to: no actor called "x"',
      'data.messages[4].from: no actor called "y"',
    ]);
  });

  it('check_WhenTwoActorsShareAnId_ShouldRefuseTheSecond', () => {
    const actors = [valid.actors[0]!, { id: 'a', label: 'Again' }];
    expect(errorsOf({ actors, messages: [{ from: 'a', to: 'a', text: 'x' }] }).errors).toEqual([
      'data.actors[1].id: duplicate id "a"',
    ]);
  });

  it('check_WhenAMessageGoesToItsOwnActor_ShouldAcceptIt', () => {
    expect(
      errorsOf({ ...valid, messages: [{ from: 'a', to: 'a', text: 'Think' }] }).errors,
    ).toEqual([]);
  });

  it('check_WhenAKeyIsUnknown_ShouldReportItsPath', () => {
    expect(errorsOf({ ...valid, title: 'x' }).errors).toEqual(['data.title: unknown field']);
    expect(
      errorsOf({ ...valid, messages: [{ ...valid.messages[0]!, colour: 'red' }] }).errors,
    ).toEqual(['data.messages[0].colour: unknown field']);
  });

  it('check_WhenTheLimitsAreBroken_ShouldReportEachOneWithItsPath', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `a${i}`, label: 'x' }));
    expect(errorsOf({ ...valid, actors: many(1) }).errors).toEqual([
      'data.actors: at least 2 items',
    ]);
    expect(errorsOf({ ...valid, actors: many(7) }).errors).toEqual([
      'data.actors: at most 6 items',
    ]);
    expect(errorsOf({ ...valid, messages: [] }).errors).toEqual(['data.messages: at least 1 item']);
    expect(
      errorsOf({ ...valid, messages: Array.from({ length: 13 }, () => valid.messages[0]) }).errors,
    ).toEqual(['data.messages: at most 12 items']);
    expect(
      errorsOf({
        actors: [
          { id: 'i'.repeat(21), label: 'l'.repeat(21), icon: 'nope' },
          { id: 'b', label: 'B' },
        ],
        messages: [{ from: 'b', to: 'b', text: 't'.repeat(41), kind: 'shout', highlight: 'yes' }],
      }).errors.map((e) => e.replace(/\(got.*$/, '').replace(/ near.*$/, '')),
    ).toEqual([
      'data.actors[0].id: at most 20 characters ',
      'data.actors[0].label: at most 20 characters ',
      expect.stringContaining('data.actors[0].icon:'),
      'data.messages[0].text: at most 40 characters ',
      expect.stringContaining('data.messages[0].kind: expected one of'),
      'data.messages[0].highlight: expected true or false',
    ]);
  });

  it('guide_WhenItListsTheIconNames_ShouldListEveryNameInIconsJson', () => {
    const listed = /<!-- icons -->([\s\S]*?)<!-- \/icons -->/.exec(guide)?.[1] ?? '';
    const names = [...listed.matchAll(/`([a-z0-9-]+)`/g)].map((m) => m[1]);
    expect(names.sort()).toEqual(iconsJson.icons.map((i) => i.name).sort());
  });

  it('guide_WhenItSaysWhatFits_ShouldGiveATablePerSlotAndNotTheOldFalseClaims', () => {
    for (const slot of ['image', 'image-points', 'image-right', 'column'])
      expect(guide).toMatch(new RegExp(`\\| \`${slot}\` \\(\\d+ x \\d+\\) \\|`));
    expect(guide).not.toContain('about 450 px');
    expect(guide).not.toContain('about 6 messages');
  });

  it('inWords_WhenThereIsOneMessage_ShouldSayMessageNotMessages', () => {
    expect(inWords(valid)).toMatch(/^Sequence of 1 message between 2 actors: A, B\./);
  });

  it('inWords_WhenGiven_ShouldNameEveryMessageInOrderWithKindAndHighlight', () => {
    const data: SequenceData = {
      ...valid,
      messages: [
        { from: 'a', to: 'b', text: 'First', highlight: true },
        { from: 'b', to: 'a', text: 'Second', kind: 'reply' },
        { from: 'b', to: 'b', text: 'Third', kind: 'async' },
      ],
    };
    const words = inWords(data);
    expect(words).toContain('Message 1: from A to B, call, highlighted: First.');
    expect(words).toContain('Message 2: from B to A, reply: Second.');
    expect(words).toContain('Message 3: from B to B (to itself), async: Third.');
    expect(words.indexOf('First')).toBeLessThan(words.indexOf('Second'));
  });
});

// Text widths as the page measures them, estimated here: 11 px a character at 22 px.
const measure = (text: string, _weight: number, size: number) => text.length * size * 0.5;
const slot = { width: 1680, height: 580 };
const people = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `a${i}`, label: `Actor ${i}` }));

describe('sequence layout', () => {
  it('layout_WhenTwelveMessagesFit_ShouldPlaceEachBelowTheLastInsideTheSlot', () => {
    const messages = Array.from({ length: 12 }, (_, i) => ({
      from: `a${i % 2}`,
      to: `a${(i + 1) % 2}`,
      text: `Message ${i}`,
    }));
    const result = layoutSequence({ actors: people(2), messages }, measure, slot);
    if (!('placed' in result)) throw new Error(result.error);
    const ys = result.placed.messages.map((m) => m.y);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    expect(new Set(ys).size).toBe(12);
    expect(result.placed.lifeBottom).toBeLessThanOrEqual(slot.height);
    expect(result.placed.level.size).toBeGreaterThanOrEqual(20);
  });

  it('layout_WhenAMessageGoesRight_ShouldEndAtTheBarOfTheActorItGoesTo', () => {
    const data = {
      actors: people(3),
      messages: [
        { from: 'a0', to: 'a2', text: 'Right' },
        { from: 'a2', to: 'a0', text: 'Left' },
      ],
    };
    const result = layoutSequence(data, measure, slot);
    if (!('placed' in result)) throw new Error(result.error);
    const [x0, , x2] = result.placed.actors.map((a) => a.x);
    const [right, left] = result.placed.messages;
    expect(right!.toX).toBe(x2! - 7);
    expect(right!.fromX).toBe(x0! + 7);
    expect(left!.toX).toBe(x0! + 7);
    expect(left!.fromX).toBe(x2! - 7);
  });

  it('layout_WhenATextIsFortyCharactersAcrossFourLifelines_ShouldSitInOneGapBetweenTwoLifelines', () => {
    const data = { actors: people(5), messages: [{ from: 'a0', to: 'a4', text: 'W'.repeat(40) }] };
    const result = layoutSequence(data, measure, slot);
    if (!('placed' in result)) throw new Error(result.error);
    const m = result.placed.messages[0]!;
    const xs = result.placed.actors.map((a) => a.x);
    const gap = xs.findIndex((x, i) => i < 4 && m.textX > x && m.textX + m.textW < xs[i + 1]!);
    expect(gap).toBeGreaterThanOrEqual(0);
  });

  it('layout_WhenTheActorsAreTooWide_ShouldRefuseWithTheNumbersAndWhatToChange', () => {
    const data = {
      actors: Array.from({ length: 6 }, (_, i) => ({ id: `a${i}`, label: 'W'.repeat(20) })),
      messages: [{ from: 'a0', to: 'a1', text: 'x' }],
    };
    const result = layoutSequence(data, measure, { width: 600, height: 580 });
    expect(result).toEqual({
      error: expect.stringMatching(
        /^data\.actors: too wide for this picture: the actor names need \d+ px across and the slot has 600\. Use fewer actors/,
      ),
    });
  });

  it('layout_WhenTheMessagesAreTooTall_ShouldRefuseWithTheHeightAndWhatToChange', () => {
    const messages = Array.from({ length: 12 }, () => ({ from: 'a0', to: 'a0', text: 'Self' }));
    const result = layoutSequence({ actors: people(2), messages }, measure, slot);
    expect(result).toEqual({
      error: expect.stringMatching(
        /^data\.messages: too many for this picture: 12 messages need \d+ px of height and the slot has 580\./,
      ),
    });
  });
});
