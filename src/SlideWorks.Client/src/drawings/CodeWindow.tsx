import { useEffect, useRef, useState, type CSSProperties } from 'react';
import codeTheme from '@contracts/code-theme.json' with { type: 'json' };
import { codeFontLoaded } from '../look/fontsSettled';
import './CodeWindow.css';
import { highlight, plainLines, type CodeLine } from './highlight';
import { useWindowMarks } from './tokens';
import type { CodeLanguage, CodePanel, DrawingState, Tone } from './types';

export const LANGUAGE_NAMES: Record<CodeLanguage, string> = {
  csharp: 'C#',
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  tsx: 'TSX',
  json: 'JSON',
  yaml: 'YAML',
  sql: 'SQL',
  bash: 'Bash',
  python: 'Python',
  go: 'Go',
  java: 'Java',
  kotlin: 'Kotlin',
  scala: 'Scala',
  swift: 'Swift',
  rust: 'Rust',
  html: 'HTML',
  css: 'CSS',
  text: 'Text',
};

// The bar's text is a little under the code's, and never under 22 px, so it reads from the back of a room.
const barSize = (fontSize: number) => Math.max(22, Math.round(fontSize * 0.72));

const ranges = (numbers: readonly number[]) =>
  numbers
    .slice()
    .sort((a, b) => a - b)
    .join(', ');

// What changed, in words, as the window's label says it: the added lines, then the removed ones.
export function changesInWords(panel: CodePanel): string[] {
  const parts: string[] = [];
  if (panel.added?.length) parts.push(`added: ${ranges(panel.added)}`);
  if (panel.removed?.length) parts.push(`removed: ${ranges(panel.removed)}`);
  return parts;
}

// The window in words, for someone who can't see it: the language, the length, and which lines are added, removed or
// lit.
function describe(panel: CodePanel, lines: number, lit: ReadonlySet<number> | undefined): string {
  const parts = [
    `${LANGUAGE_NAMES[panel.language]} code, ${lines} ${lines === 1 ? 'line' : 'lines'}`,
  ];
  if (panel.file !== undefined) parts.unshift(panel.file);
  if (panel.label !== undefined) parts.unshift(panel.label);
  parts.push(...changesInWords(panel));
  if (lit?.size) parts.push(`lit: ${ranges([...lit])}`);
  return parts.join(', ');
}

type Drawn = { key: string; lines: CodeLine[]; state: DrawingState };

// A window of code in snipgrapher's look (SW-1630 C2): three dots, the file name at the left and the language at the
// right, JetBrains Mono at 1.6 line height, Shiki's one-light theme on a light slide and night-owl on a dark one.
// The code is drawn uncoloured at once, and coloured when Shiki has loaded, in the same boxes, so nothing moves. If the
// colours can't be had, the code stays uncoloured and data-drawing says failed, without data-drawing-error (C3).
export function CodeWindow({
  panel,
  width,
  height,
  fontSize,
  tone,
  lit,
  dim,
  hideLanguage,
}: {
  panel: CodePanel;
  width: number;
  height: number;
  fontSize: number;
  tone: Tone;
  lit?: ReadonlySet<number>;
  dim?: boolean;
  // Leaves the language's name out of the bar (a picture whose window is too narrow for it beside the label). It stays in
  // the window's accessible name.
  hideLanguage?: boolean;
}) {
  const { text, language } = panel;
  const key = `${tone}\n${language}\n${text}`;
  const [drawn, setDrawn] = useState<Drawn>();
  const ref = useRef<HTMLDivElement>(null);
  // The marks come from the same tokens the charts read, before the first paint and again when the look changes
  // (readWindowMarks, tokens.ts).
  const read = useWindowMarks(ref, tone);
  const marks = read?.marks;

  useEffect(() => {
    let current = true;
    Promise.all([highlight(text, language, tone), codeFontLoaded()]).then(
      ([lines]) => {
        if (current) setDrawn({ key, lines, state: 'done' });
      },
      () => {
        // The code is on screen and readable, so no data-drawing-error: that attribute rejects the whole render.
        if (current) setDrawn({ key, lines: plainLines(text), state: 'failed' });
      },
    );
    return () => {
      current = false;
    };
  }, [key, text, language, tone]);

  const ready = drawn?.key === key ? drawn : undefined;
  const lines = ready?.lines ?? plainLines(text);
  const theme = codeTheme[tone];
  const style = {
    width,
    height,
    fontSize,
    '--code-ground': theme.ground,
    '--code-ink': theme.ink,
    '--code-bar-text': theme.barText,
    '--code-bar-size': `${barSize(fontSize)}px`,
    '--code-shadow': theme.shadow,
    '--code-accent': marks?.accent,
    '--code-good': marks?.good,
    '--code-bad': marks?.bad,
    '--code-radius': `${codeTheme.radius}px`,
    '--code-tint-added': `${theme.tints.added}%`,
    '--code-tint-removed': `${theme.tints.removed}%`,
    '--code-tint-lit': `${theme.tints.lit}%`,
  } as CSSProperties;

  return (
    <div
      className="code-window"
      role="group"
      ref={ref}
      aria-label={describe(panel, lines.length, lit)}
      data-testid="code-window"
      data-code-font=""
      data-tone={tone}
      data-marks={read?.unreadable.length ? read.unreadable.join(' ') : undefined}
      data-drawing={ready?.state ?? 'pending'}
      style={style}
    >
      <div className="code-window-bar">
        {codeTheme.dots.map((colour) => (
          <span key={colour} className="code-window-dot" style={{ background: colour }} />
        ))}
        <span className="code-window-name">
          {panel.label !== undefined && <span className="code-window-label">{panel.label}</span>}
          {panel.file !== undefined && <span className="code-window-file">{panel.file}</span>}
        </span>
        {hideLanguage !== true && (
          <span className="code-window-language">{LANGUAGE_NAMES[language]}</span>
        )}
      </div>
      <pre className="code-window-body">
        <code>
          {lines.map((line, index) => {
            const number = index + 1;
            const isLit = lit?.has(number) === true;
            return (
              <span
                key={number}
                className="code-line"
                data-testid="code-line"
                data-line={number}
                data-added={panel.added?.includes(number) ? '' : undefined}
                data-removed={panel.removed?.includes(number) ? '' : undefined}
                data-lit={isLit ? '' : undefined}
                data-dim={dim === true && !isLit ? '' : undefined}
              >
                {line.map((token, at) => (
                  <span key={at} style={token.colour ? { color: token.colour } : undefined}>
                    {token.content}
                  </span>
                ))}
              </span>
            );
          })}
        </code>
      </pre>
    </div>
  );
}
