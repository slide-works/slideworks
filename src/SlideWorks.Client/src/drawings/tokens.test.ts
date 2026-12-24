import palettes from '@contracts/palettes.json' with { type: 'json' };
import codeTheme from '@contracts/code-theme.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../templates/editor/contrast';
import { fontOf, readDrawTokens, readWindowMarks, windowMarks, windowToneFor } from './tokens';

const cobalt = palettes.palettes.find((p) => p.isDefault)!.tokens as Record<string, string>;

function elementWith(tokens: Record<string, string>) {
  const element = document.createElement('div');
  for (const [name, value] of Object.entries(tokens))
    element.style.setProperty(`--sw-${name}`, value);
  element.style.setProperty('--sw-font-body', "'Body'");
  element.style.setProperty('--sw-font-head', "'Head'");
  document.body.append(element);
  return element;
}

describe('readDrawTokens', () => {
  it('reads the light surface from the palette', () => {
    const t = readDrawTokens(elementWith(cobalt), 'light');
    expect(t.ink).toBe(cobalt.ink);
    expect(t.accentPast).toBe(cobalt['accent-past']);
    expect(t.fontBody).toBe("'Body'");
    expect(fontOf(t, 'head')).toEqual({ fontFamily: "'Head'" });
  });

  it('reads the dark surface, with a colour for each mark that reads at 4.5:1 on it', () => {
    const t = readDrawTokens(elementWith(cobalt), 'dark');
    expect(t.paper).toBe(cobalt.night);
    for (const name of ['ink', 'muted', 'accent', 'good', 'bad', 'warn'] as const)
      expect(contrastRatio(t[name], t.paper), name).toBeGreaterThanOrEqual(4.5);
  });

  it('takes the dark muted ink from night-2, as a dark slide does (surface.css)', () => {
    expect(readDrawTokens(elementWith(cobalt), 'dark').muted).toBe(cobalt['night-2']);
  });

  it('reads a shortened hex colour in full', () => {
    const t = readDrawTokens(elementWith({ ...cobalt, card: '#fff' }), 'light');
    expect(t.card).toBe('#ffffff');
  });

  it('refuses a token that is missing or is not a hex colour', () => {
    const without = Object.fromEntries(Object.entries(cobalt).filter(([name]) => name !== 'ink'));
    expect(() => readDrawTokens(elementWith(without), 'light')).toThrow('--sw-ink is not set');
    expect(() => readDrawTokens(elementWith({ ...cobalt, ink: 'red' }), 'light')).toThrow(
      'not a hex colour',
    );
  });
});

describe('windowToneFor', () => {
  const palettesList = palettes.palettes as unknown as {
    name: string;
    tokens: Record<string, string>;
  }[];
  // Midnight's normal slides are dark too, so its light surface gets the dark window (D15).
  const expected: Record<string, [string, string]> = {
    cobalt: ['light', 'dark'],
    ember: ['light', 'dark'],
    plum: ['light', 'dark'],
    midnight: ['dark', 'dark'],
  };

  it.each(palettesList)('picks the window for both surfaces of $name', (palette) => {
    const element = elementWith(palette.tokens);
    const light = readDrawTokens(element, 'light').paper;
    const dark = readDrawTokens(element, 'dark').paper;
    expect([windowToneFor(light), windowToneFor(dark)]).toEqual(expected[palette.name]);
  });

  it('reads a shortened hex colour and refuses anything else', () => {
    expect(windowToneFor('#fff')).toBe('light');
    expect(windowToneFor('#000')).toBe('dark');
    expect(() => windowToneFor('red')).toThrow('not a hex colour');
  });
});

describe('readWindowMarks', () => {
  it('reads only accent, good and bad, so a colour-mix card on a dark slide is no matter', () => {
    const element = elementWith({ ...cobalt, card: 'color-mix(in srgb, #fff 8%, #111)' });
    expect(() => readDrawTokens(element, 'light')).toThrow('not a hex colour');
    for (const tone of ['light', 'dark'] as const) {
      const { marks, unreadable } = readWindowMarks(element, tone);
      expect(unreadable).toEqual([]);
      expect(marks).toEqual(windowMarks(readDrawTokens(elementWith(cobalt), tone), tone));
    }
  });

  it('names a mark it cannot read and draws it in the window ink, never a made-up colour', () => {
    const element = elementWith({ ...cobalt, good: 'color-mix(in srgb, red, blue)' });
    const { marks, unreadable } = readWindowMarks(element, 'light');
    expect(unreadable).toEqual(['good']);
    expect(marks.good).toBe(codeTheme.light.ink);
    expect(marks.bad).toBe(windowMarks(readDrawTokens(elementWith(cobalt), 'light'), 'light').bad);
  });

  it('names a mark whose token is not set', () => {
    const without = Object.fromEntries(Object.entries(cobalt).filter(([name]) => name !== 'bad'));
    expect(readWindowMarks(elementWith(without), 'dark').unreadable).toEqual(['bad']);
  });
});
