import { useState } from 'react';
import { CodeWindow } from './CodeWindow';
import { SAMPLES } from './CodeWindow.samples';
import type { CodePanel, Tone } from './types';

// Spec-only support: component tests can't pass a Set across the page boundary, so the lit lines come as numbers.
export function CodeWindowFixture({
  panel,
  width = 900,
  height = 460,
  fontSize = 26,
  tone,
  lit,
  dim,
}: {
  panel: CodePanel;
  width?: number;
  height?: number;
  fontSize?: number;
  tone: Tone;
  lit?: number[];
  dim?: boolean;
}) {
  return (
    <CodeWindow
      panel={panel}
      width={width}
      height={height}
      fontSize={fontSize}
      tone={tone}
      lit={lit ? new Set(lit) : undefined}
      dim={dim}
    />
  );
}

// Spec-only: the five languages in one sheet, on the slide colour of the tone.
export function CodeWindowGallery({ tone }: { tone: Tone }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(2, 900px)',
        gap: 48,
        padding: 48,
        width: 'max-content',
        background: tone === 'light' ? 'var(--sw-paper)' : 'var(--sw-night)',
      }}
    >
      {Object.values(SAMPLES).map((panel) => (
        <CodeWindow
          key={panel.language}
          panel={panel}
          width={900}
          height={460}
          fontSize={26}
          tone={tone}
        />
      ))}
    </div>
  );
}

// Spec-only: before and after side by side, and one line lit step by step, as on the reference sheet.
export function CodeWindowSteps({ tone }: { tone: Tone }) {
  const before: CodePanel = {
    language: 'csharp',
    label: 'Before',
    text: [
      'public Task<Rate> GetRate(int id)',
      '{',
      '    // Every page view asks',
      '    return supplier.Quote(id);',
      '}',
    ].join('\n'),
    removed: [3, 4],
  };
  const after: CodePanel = {
    language: 'csharp',
    label: 'After',
    text: [
      'public Task<Rate> GetRate(int id)',
      '{',
      '    return cache.GetOrAdd(id,',
      '        () => supplier.Quote(id));',
      '}',
    ].join('\n'),
    added: [3, 4],
  };
  return (
    <div
      style={{
        display: 'grid',
        gap: 48,
        padding: 48,
        width: 'max-content',
        background: tone === 'light' ? 'var(--sw-paper)' : 'var(--sw-night)',
      }}
    >
      <div style={{ display: 'flex', gap: 48 }}>
        <CodeWindow panel={before} width={816} height={330} fontSize={26} tone={tone} />
        <CodeWindow panel={after} width={816} height={330} fontSize={26} tone={tone} />
      </div>
      <CodeWindow
        panel={SAMPLES.csharp!}
        width={1680}
        height={470}
        fontSize={28}
        tone={tone}
        lit={new Set([6, 7])}
        dim
      />
    </div>
  );
}

// Spec-only: the same window, with a button that dims every line but the sixth, so a test can look at both states.
export function CodeWindowDimmable({ panel, tone }: { panel: CodePanel; tone: Tone }) {
  const [dim, setDim] = useState(false);
  return (
    <div>
      <button data-testid="dim" onClick={() => setDim(true)}>
        dim
      </button>
      <CodeWindow
        panel={panel}
        width={900}
        height={460}
        fontSize={26}
        tone={tone}
        lit={new Set([6])}
        dim={dim}
      />
    </div>
  );
}

// Spec-only: the same window with a button that switches its tone and one that changes its text, so a test can change
// either while the colours are still loading.
export function CodeWindowSwitchable({ panel }: { panel: CodePanel }) {
  const [tone, setTone] = useState<Tone>('light');
  const [text, setText] = useState(panel.text);
  return (
    <div>
      <button data-testid="dark" onClick={() => setTone('dark')}>
        dark
      </button>
      <button data-testid="other" onClick={() => setText('other();')}>
        other
      </button>
      <CodeWindow panel={{ ...panel, text }} width={900} height={460} fontSize={26} tone={tone} />
    </div>
  );
}
