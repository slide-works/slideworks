import palettes from '@contracts/palettes.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../templates/editor/contrast';
import { fontOf, readDrawTokens } from './tokens';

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
