import { useEffect, useState, type CSSProperties } from 'react';
import codeTheme from '@contracts/code-theme.json' with { type: 'json' };
import { codeFontLoaded } from '../look/fontsSettled';
import './CodeWindow.css';
import { highlight, plainLines, type CodeLine } from './highlight';
import type { CodeLanguage, CodePanel, DrawingState, Tone } from './types';

const LANGUAGE_NAMES: Record<CodeLanguage, string> = {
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

// The window in words, for someone who can't see it: the language, the length, and which lines are added or removed.
function describe(panel: CodePanel, lines: number): string {
  const parts = [
    `${LANGUAGE_NAMES[panel.language]} code, ${lines} ${lines === 1 ? 'line' : 'lines'}`,
  ];
  if (panel.file !== undefined) parts.unshift(panel.file);
  if (panel.label !== undefined) parts.unshift(panel.label);
  if (panel.added?.length) parts.push(`added: ${ranges(panel.added)}`);
  if (panel.removed?.length) parts.push(`removed: ${ranges(panel.removed)}`);
  return parts.join(', ');
}

type Drawn = { key: string; lines: CodeLine[]; state: DrawingState; error?: string };

// A window of code in snipgrapher's look (SW-1630 C2): three dots, the file name at the left and the language at the
// right, JetBrains Mono at 1.6 line height, Shiki's one-light theme on a light slide and night-owl on a dark one.
// The code is drawn uncoloured at once, and coloured when Shiki has loaded, in the same boxes, so nothing moves. If the
// colours can't be had, the code stays uncoloured and data-drawing says failed.
export function CodeWindow({
  panel,
  width,
  height,
  fontSize,
  tone,
  lit,
  dim,
}: {
  panel: CodePanel;
  width: number;
  height: number;
  fontSize: number;
  tone: Tone;
  lit?: ReadonlySet<number>;
  dim?: boolean;
}) {
  const { text, language } = panel;
  const key = `${tone}\n${language}\n${text}`;
  const [drawn, setDrawn] = useState<Drawn>();

  useEffect(() => {
    let current = true;
    Promise.all([highlight(text, language, tone), codeFontLoaded()]).then(
      ([lines]) => {
        if (current) setDrawn({ key, lines, state: 'done' });
      },
      (error: unknown) => {
        if (current) {
          const reason = error instanceof Error ? error.message : String(error);
          setDrawn({ key, lines: plainLines(text), state: 'failed', error: reason });
        }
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
    '--code-radius': `${codeTheme.radius}px`,
    '--code-tint-added': `${theme.tints.added}%`,
    '--code-tint-removed': `${theme.tints.removed}%`,
    '--code-tint-lit': `${theme.tints.lit}%`,
  } as CSSProperties;

  return (
    <div
      className="code-window"
      role="group"
      aria-label={describe(panel, lines.length)}
      data-testid="code-window"
      data-code-font=""
      data-tone={tone}
      data-drawing={ready?.state ?? 'pending'}
      data-drawing-error={ready?.error}
      style={style}
    >
      <div className="code-window-bar">
        {codeTheme.dots.map((colour) => (
          <span key={colour} className="code-window-dot" style={{ background: colour }} />
        ))}
        <span className="code-window-name">
          {panel.label !== undefined && <span className="code-window-label">{panel.label}</span>}
          {panel.file !== undefined && <span>{panel.file}</span>}
        </span>
        <span className="code-window-language">{LANGUAGE_NAMES[language]}</span>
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
