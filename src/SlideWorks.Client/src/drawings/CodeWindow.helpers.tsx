import { useState, type CSSProperties } from 'react';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import { CodeWindow } from './CodeWindow';
import { SAMPLES } from './CodeWindow.samples';
import { windowToneFor } from './tokens';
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
  hideLanguage,
}: {
  panel: CodePanel;
  width?: number;
  height?: number;
  fontSize?: number;
  tone: Tone;
  lit?: number[];
  dim?: boolean;
  hideLanguage?: boolean;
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
      hideLanguage={hideLanguage}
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

// Spec-only: a window on a slide of the Midnight palette, whose normal slides are dark. The tone comes from the ground.
export function CodeWindowOnMidnight() {
  const midnight = palettes.palettes.find((palette) => palette.name === 'midnight')!.tokens;
  const style = Object.fromEntries(
    Object.entries(midnight).map(([name, value]) => [`--sw-${name}`, value]),
  ) as CSSProperties;
  return (
    <div style={{ ...style, padding: 48, width: 'max-content', background: 'var(--sw-paper)' }}>
      <CodeWindow
        panel={{ ...SAMPLES.csharp!, added: [4], removed: [3] }}
        width={1100}
        height={470}
        fontSize={28}
        tone={windowToneFor(midnight.paper)}
        lit={new Set([6, 7])}
        dim
      />
    </div>
  );
}

// Spec-only: a window whose palette a button changes on its parent, as the look panel does, with no change to its props.
const PLUM_MARKS = {
  '--sw-accent': '#6d28d9',
  '--sw-good': '#0b6b3a',
  '--sw-bad': '#a3122d',
} as CSSProperties;
export function CodeWindowRepaletteable({ panel, tone }: { panel: CodePanel; tone: Tone }) {
  const [plum, setPlum] = useState(false);
  return (
    <div style={plum ? PLUM_MARKS : undefined}>
      <button data-testid="plum" onClick={() => setPlum(true)}>
        plum
      </button>
      <CodeWindow
        panel={panel}
        width={900}
        height={460}
        fontSize={26}
        tone={tone}
        lit={new Set([3])}
      />
    </div>
  );
}

// Spec-only: a dark slide, where --sw-card is a colour-mix, with the light window on it (a template whose night colour is light).
export function CodeWindowLightOnDarkSlide({ panel }: { panel: CodePanel }) {
  return (
    <div
      style={
        {
          '--sw-card': 'color-mix(in srgb, #ffffff 8%, #111111)',
          background: '#111111',
          padding: 48,
          width: 'max-content',
        } as CSSProperties
      }
    >
      <CodeWindow panel={panel} width={900} height={460} fontSize={26} tone="light" />
    </div>
  );
}
