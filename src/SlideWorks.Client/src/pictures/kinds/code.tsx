import { useRef } from 'react';
import { CodeWindow, LANGUAGE_NAMES, changesInWords } from '../../drawings/CodeWindow';
import { codeFit, columnsOf, lineHeightRatio, panelGap, windowBar } from '../../drawings/codeFit';
import { useDrawTokens, windowToneFor } from '../../drawings/tokens';
import { CODE_LANGUAGES, type CodePanel } from '../../drawings/types';
import { litAt, litInWords } from '../../slides/layouts/CodeLayoutFocus';
import type { DrawProps, PictureKind } from '../types';
import { SR_ONLY } from './screens/words';

type Focus = { from: number; to: number };
export type CodeData = CodePanel & { after?: CodePanel; focus?: Focus[] };

// The most lines a panel has (C1).
const MAX_LINES = 12;
// The longest code text: 12 lines of 110 columns and the breaks between them, with room for wide characters (C1).
const MAX_LENGTH = 1500;
// The type size the window is laid out at when the code does not fit its slot. The code is never made smaller: it runs
// past the window or the picture, and the page refuses it.
const MIN_SIZE = 24;

// A panel in words: its label (or the name of its side), file, language, then the lines added and removed and the lines
// lit.
const panelWords = (panel: CodePanel, name: string, lit?: ReadonlySet<number>) =>
  [
    [`${panel.label ?? name}:`, panel.file, `${LANGUAGE_NAMES[panel.language]} code`]
      .filter((part) => part !== undefined)
      .join(' '),
    ...changesInWords(panel).map((part) => `lines ${part}`),
    ...(lit === undefined ? [] : [`lit: ${litInWords(lit).toLowerCase()}`]),
  ].join(', ');

function Draw({ data, width, height, tone: surface }: DrawProps<CodeData>) {
  const { after, focus, ...code } = data;
  const ref = useRef<HTMLElement>(null);
  const tokens = useDrawTokens(ref, surface);
  const panels = after === undefined ? [code] : [code, after];
  const size = codeFit({ panels, width, height }) ?? MIN_SIZE;
  const rows = Math.max(...panels.map((panel) => panel.text.split('\n').length));
  const windowHeight = windowBar + rows * lineHeightRatio * size;
  const windowWidth = after === undefined ? width : (width - panelGap) / 2;
  const lit = litAt(focus, 'all', 0);
  const words = [
    after === undefined
      ? panelWords(code, 'Code', lit?.lines)
      : `${panelWords(code, 'Before')}. ${panelWords(after, 'After')}`,
  ];
  // The window follows the card's real colour, not the surface setting: Midnight's light surface has a dark card (D15).
  // Until the tokens are read the drawing says it is pending, in the first render (C3).
  const tone = tokens === undefined ? undefined : windowToneFor(tokens.card);
  return (
    <figure
      ref={ref}
      aria-label={
        after === undefined
          ? `${code.file ?? 'Code'}, ${LANGUAGE_NAMES[code.language]} code`
          : `Before and after, ${LANGUAGE_NAMES[code.language]} code`
      }
      data-drawing={tone === undefined ? 'pending' : undefined}
      className="m-0 flex items-center justify-between"
      style={{ width, height, alignContent: 'center', alignItems: 'center' }}
    >
      {tone !== undefined &&
        panels.map((panel, index) => (
          <div key={index} data-testid={index === 0 ? 'code-panel' : 'code-after-panel'}>
            <CodeWindow
              panel={panel}
              width={windowWidth}
              height={windowHeight}
              fontSize={size}
              tone={tone}
              lit={index === 0 ? lit?.lines : undefined}
              dim={index === 0 && lit !== undefined}
            />
          </div>
        ))}
      <figcaption style={SR_ONLY}>{words.join('')}</figcaption>
    </figure>
  );
}

const panelShape = (c: Parameters<PictureKind<CodeData>['check']>[1]) => ({
  text: c.text(MAX_LENGTH, { lines: true }),
  language: c.oneOf(CODE_LANGUAGES),
  file: c.optional(c.text(60)),
  label: c.optional(c.text(24)),
  added: c.optional(c.list(1, MAX_LINES, c.whole(1, MAX_LINES))),
  removed: c.optional(c.list(1, MAX_LINES, c.whole(1, MAX_LINES))),
});

// A tab is refused in the server's words ("use spaces, not tabs"), not the generic ones of a control character, so the
// text is read with its tabs turned into spaces after the refusal has been made.
function withoutTabs(c: Parameters<PictureKind<CodeData>['check']>[1], data: unknown): unknown {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return data;
  const copy: Record<string, unknown> = { ...data };
  const clean = (panel: unknown, path: string) => {
    if (typeof panel !== 'object' || panel === null || Array.isArray(panel)) return panel;
    const own: Record<string, unknown> = { ...panel };
    for (const name of ['text', 'file']) {
      const value = own[name];
      if (typeof value === 'string' && value.includes('\t')) {
        c.fail(`${path}.${name}`, 'use spaces, not tabs');
        own[name] = value.replaceAll('\t', ' ');
      }
    }
    return own;
  };
  const top = clean(copy, 'data') as Record<string, unknown>;
  if ('after' in top) top.after = clean(top.after, 'data.after');
  return top;
}

export const kind: PictureKind<CodeData> = {
  name: 'code',
  check(data, c) {
    const rule = c.object({
      ...panelShape(c),
      after: c.optional(c.object(panelShape(c))),
      focus: c.optional(
        c.list(1, 5, c.object({ from: c.whole(1, MAX_LINES), to: c.whole(1, MAX_LINES) })),
      ),
    });
    const read = c.run(rule, withoutTabs(c, data));
    if (read === undefined) return undefined;
    const lengthOf = (panel: CodePanel) => panel.text.split('\n').length;
    const panels = [
      { path: 'data', panel: read as CodePanel },
      ...(read.after === undefined ? [] : [{ path: 'data.after', panel: read.after }]),
    ];
    for (const { path, panel } of panels) {
      const lines = lengthOf(panel);
      if (lines > MAX_LINES) c.fail(`${path}.text`, `at most ${MAX_LINES} lines (got ${lines})`);
      for (const name of ['added', 'removed'] as const)
        panel[name]?.forEach((line, index) => {
          if (line > lines)
            c.fail(`${path}.${name}[${index}]`, `at most ${lines} (the number of lines)`);
        });
    }
    if (read.focus !== undefined) {
      if (read.after !== undefined) c.fail('data.focus', 'not allowed with after');
      else {
        const lines = lengthOf(read as CodePanel);
        read.focus.forEach(({ from, to }, index) => {
          if (from > lines)
            c.fail(`data.focus[${index}].from`, `at most ${lines} (the number of lines)`);
          if (to < from) c.fail(`data.focus[${index}].to`, `at least ${from}`);
          else if (to > lines)
            c.fail(`data.focus[${index}].to`, `at most ${lines} (the number of lines)`);
        });
      }
    }
    // Too much code for the roomiest slot (the image slot, as wide as a slide's code area) is refused here, in the words
    // of the code layout. A slot that is tighter shows the same code at its own size, and the page refuses what cannot be
    // read there.
    if (c.ok())
      for (const { path, panel } of panels) {
        const own = read.after === undefined ? [panel] : [panel, panel];
        if (codeFit({ panels: own, width: 1680, height: 580 }) === null) {
          const lines = lengthOf(panel);
          const columns = Math.max(1, ...panel.text.split('\n').map(columnsOf));
          c.fail(
            `${path}.text`,
            `too much code for this picture: ${lines} lines, longest ${columns} characters`,
          );
        }
      }
    return c.ok() ? read : undefined;
  },
  Draw,
};
