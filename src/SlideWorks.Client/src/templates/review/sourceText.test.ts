import { describe, expect, it } from 'vitest';
import type { TreeNode } from '../../slides/custom/layoutTree';
import { cssText, markupText } from './sourceText';

// The owner approves a layout from these two texts, so each is compared whole: what one of them
// left out would be approved unseen.
const PREFIX = 'cl-0a1b2c3d-bar-chart2__';

const node = (tag: string, rest: Partial<TreeNode> = {}): TreeNode => ({
  tag,
  classes: [],
  vars: [],
  variants: [],
  children: [],
  ...rest,
});

describe('markupText', () => {
  it('writes every tag and attribute a checked tree can hold', () => {
    const root = [
      node('div', {
        classes: [`${PREFIX}chart`, `${PREFIX}wide`],
        children: [
          node('h2', { slot: 'headline' }),
          node('h3', { slot: 'note', if: 'note', step: 1 }),
          node('p', { classes: [`${PREFIX}quiet`], step: 2 }),
          node('ul', {
            children: [
              node('li', {
                each: 'bars',
                step: 0,
                vars: [
                  { name: '--v', slot: 'share' },
                  { name: '--w', slot: 'width' },
                ],
                variants: [
                  { slot: 'state', classes: { alert: `${PREFIX}is-alert` } },
                  { slot: 'size', classes: { big: `${PREFIX}is-big` } },
                ],
                children: [
                  node('span', { slot: 'label' }),
                  node('b', { slot: 'item', each: 'tags' }),
                  node('i'),
                  node('em'),
                  node('strong'),
                ],
              }),
            ],
          }),
        ],
      }),
      node('ol'),
    ];

    expect(markupText({ version: 1, scope: '0a1b2c3d', root })).toBe(
      [
        '<div class="chart wide">',
        '  <h2 data-slot="headline"></h2>',
        '  <h3 data-slot="note" data-if="note" data-step="1"></h3>',
        '  <p class="quiet" data-step="2"></p>',
        '  <ul>',
        '    <li data-each="bars" data-step="each" data-var="--v: share; --w: width" data-variant="state size">',
        '      <span data-slot="label"></span>',
        '      <b data-slot="item" data-each="tags"></b>',
        '      <i></i>',
        '      <em></em>',
        '      <strong></strong>',
        '    </li>',
        '  </ul>',
        '</div>',
        '<ol></ol>',
      ].join('\n'),
    );
  });
});

describe('cssText', () => {
  it('takes the class prefix out of every form of rule and changes nothing else', () => {
    const rules = (prefix: string) =>
      [
        `.${prefix}a, .${prefix}b .${prefix}c > .${prefix}d.${prefix}is-alert {`,
        '  width: calc(var(--v) * 1%);',
        '  height: min(100%, max(10px, clamp(1px, 2px, 3px)));',
        '  color: color-mix(in srgb, var(--sw-ink) 40%, var(--sw-paper));',
        '  background: linear-gradient(to right, var(--sw-accent), transparent);',
        '  mask: radial-gradient(circle at top, currentColor, transparent);',
        '  box-shadow: 0 0 2px var(--sw-ink);',
        '  transform: rotate(45deg) translate(1px, -2.5px);',
        '  grid-template-columns: repeat(3, minmax(0, 1fr));',
        '}',
        `.${prefix}e:first-child {`,
        '  background: conic-gradient(from 0deg, var(--sw-good), var(--sw-bad));',
        '}',
        `.${prefix}e:last-child {`,
        '  background: repeating-linear-gradient(90deg, var(--sw-chip) 0, var(--sw-chip) 2px);',
        '}',
        `.${prefix}e:nth-child(2), .${prefix}e:nth-child(odd), .${prefix}e:nth-child(even) {`,
        '  font-family: var(--sw-font-mono);',
        '}',
      ].join('\n');

    expect(cssText(`${rules(PREFIX)}\n`)).toBe(rules(''));
  });
});
