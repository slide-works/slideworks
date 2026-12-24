import { useRef } from 'react';
import { CodeWindow, LANGUAGE_NAMES, changesInWords } from '../../drawings/CodeWindow';
import { codeFit, columnsOf, lineHeightRatio, panelGap, windowBar } from '../../drawings/codeFit';
import { useDrawTokens, windowToneFor } from '../../drawings/tokens';
import { CODE_LANGUAGES, type CodePanel } from '../../drawings/types';
import { litAt, litInWords } from '../../slides/layouts/CodeLayoutFocus';
import type { DrawProps, PictureKind } from '../types';
import { Refused } from './screens/Refused';
import { SR_ONLY } from './screens/words';

type Focus = { from: number; to: number };
export type CodeData = CodePanel & { after?: CodePanel; focus?: Focus[] };

// The most lines a panel has (C1).
const MAX_LINES = 12;
// The longest code text: 12 lines of 110 columns and the breaks between them, with room for wide characters (C1).
const MAX_LENGTH = 1500;
// The image slot, the roomiest (contracts/picture-sizes.json), whose size check refuses code by.
const IMAGE_SLOT = { width: 1680, height: 580 };
// The window keeps this much free at each side of the picture, so its shadow is not cut in a hard line.
const INSET = 24;
// The code's own width in the bar's type: JetBrains Mono's advance is 0.6 em.
const ADVANCE = 0.6;

// The panels that do not fit the slot at 24 px or more (the code layout's rule), each at its path and in the words the
// agent gets from check. The window's width is the slot's less its inset at both sides. A panel in a before and after
// is laid out beside another as wide, so it must fit half the width.
function tooMuch(
  panels: readonly { path: string; panel: CodePanel }[],
  width: number,
  height: number,
): { path: string; message: string }[] {
  return panels.flatMap(({ path, panel }) => {
    const own = panels.length === 1 ? [panel] : [panel, panel];
    if (codeFit({ panels: own, width: width - 2 * INSET, height }) !== null) return [];
    const lines = panel.text.split('\n');
    const columns = Math.max(1, ...lines.map(columnsOf));
    return [
      {
        path: `${path}.text`,
        message: `too much code for this picture: ${lines.length} lines, longest ${columns} characters`,
      },
    ];
  });
}

// Whether the bar of a window `width` px wide holds the panel's label and the language's name, at the bar's type size for
// code drawn at `size`: its padding, three dots, the gaps between them and the name, and both words.
function barHoldsLanguage(panel: CodePanel, width: number, size: number): boolean {
  const barSize = Math.max(22, Math.round(size * 0.72));
  const word = (text: string | undefined) =>
    text === undefined ? 0 : columnsOf(text) * ADVANCE * barSize;
  const fixed = 2 * 48 + 3 * 16 + 4 * 12 + 12;
  return fixed + word(panel.label) + word(LANGUAGE_NAMES[panel.language]) <= width;
}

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
  const label =
    after === undefined
      ? `${code.file ?? 'Code'}, ${LANGUAGE_NAMES[code.language]} code`
      : `Before and after, ${LANGUAGE_NAMES[code.language]} code`;
  // Code that does not fit the slot is refused in check's words, not drawn smaller than 24 px.
  const refused = tooMuch(
    panels.map((panel, index) => ({ panel, path: index === 0 ? 'data' : 'data.after' })),
    width,
    height,
  )[0];
  if (refused !== undefined)
    return (
      <Refused
        label={label}
        reason={`${refused.path}: ${refused.message}`}
        width={width}
        height={height}
      />
    );
  const area = width - 2 * INSET;
  const size = codeFit({ panels, width: area, height })!;
  const rows = Math.max(...panels.map((panel) => panel.text.split('\n').length));
  const windowHeight = windowBar + rows * lineHeightRatio * size;
  const windowWidth = after === undefined ? area : (area - panelGap) / 2;
  const hideLanguage = panels.some((panel) => !barHoldsLanguage(panel, windowWidth, size));
  const lit = litAt(focus, 'all', 0);
  const words =
    after === undefined
      ? panelWords(code, 'Code', lit?.lines)
      : `${panelWords(code, 'Before')}. ${panelWords(after, 'After')}`;
  // The window follows the card's real colour, not the surface setting: Midnight's light surface has a dark card (D15).
  // Until the tokens are read the drawing says it is pending, in the first render (C3).
  const tone = tokens === undefined ? undefined : windowToneFor(tokens.card);
  return (
    <figure
      ref={ref}
      aria-label={label}
      data-drawing={tone === undefined ? 'pending' : undefined}
      className="m-0 flex items-center justify-between"
      style={{ width, height, padding: `0 ${INSET}px`, boxSizing: 'border-box' }}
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
              hideLanguage={hideLanguage}
            />
          </div>
        ))}
      <figcaption style={SR_ONLY}>{words}</figcaption>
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
    // of the code layout. A slot that is tighter shows the same code at its own size, and Draw refuses what cannot be
    // read there, in the same words.
    if (c.ok())
      for (const { path, message } of tooMuch(panels, IMAGE_SLOT.width, IMAGE_SLOT.height))
        c.fail(path, message);
    return c.ok() ? read : undefined;
  },
  Draw,
};
