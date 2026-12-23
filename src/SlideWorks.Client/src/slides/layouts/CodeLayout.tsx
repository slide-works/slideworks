import { useLayoutEffect, useRef, useState } from 'react';
import { CodeWindow } from '../../drawings/CodeWindow';
import { codeFit } from '../../drawings/codeFit';
import { readDrawTokens, windowToneFor } from '../../drawings/tokens';
import type { Tone } from '../../drawings/types';
import { BodyCallout } from '../blocks/BodyCallout';
import { SlideHeading } from '../blocks/SlideHeading';
import { emphasisFor } from '../emphasis';
import type { LayoutProps } from '../slots';
import type { CodePanel } from '../slots/code';
import { calloutStep } from '../steps';
import { litAt, litInWords } from './CodeLayoutFocus';
import styles from './CodeLayout.module.css';

// The body is 1680 px wide and 580 px tall, or 470 with a callout (the fit rule's numbers, C1).
const BODY_WIDTH = 1680;
const BODY_HEIGHT = 580;
const BODY_HEIGHT_WITH_CALLOUT = 470;
const GAP = 48;
// The type size when the code does not fit (a browser without Intl.Segmenter counts a combining mark as a column).
const FALLBACK_SIZE = 24;
// The window's bar and padding, and the line height (C1).
const BAR = 112;
const LINE_HEIGHT = 1.6;

// The window's tone follows how dark the slide's ground really is, not the slide's surface setting (D15): Midnight's
// ordinary slides are dark too. The ground is the paper token of the slide's own surface, read in place. Read before
// the first paint, and again after every render, so a new look re-skins the window.
function useWindowTone(ref: React.RefObject<HTMLElement | null>): Tone | undefined {
  const [tone, setTone] = useState<Tone>();
  useLayoutEffect(() => {
    if (ref.current === null) return;
    const surface: Tone =
      ref.current.closest('[data-surface]')?.getAttribute('data-surface') === 'dark'
        ? 'dark'
        : 'light';
    const next = windowToneFor(readDrawTokens(ref.current, surface).paper);
    setTone((previous) => (previous === next ? previous : next));
  });
  return tone;
}

// The language's name for a screen reader, as the window shows it.
const SPOKEN: Partial<Record<CodePanel['language'], string>> = {
  csharp: 'C#',
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  tsx: 'TSX',
  json: 'JSON',
  yaml: 'YAML',
  sql: 'SQL',
  bash: 'Bash',
  html: 'HTML',
  css: 'CSS',
  text: 'Text',
};

function Words({ panel, testId }: { panel: CodePanel; testId: string }) {
  const language =
    SPOKEN[panel.language] ?? panel.language[0].toUpperCase() + panel.language.slice(1);
  const name = [panel.label, panel.file, `${language} code`].filter((part) => part !== undefined);
  return (
    <pre role="group" aria-label={name.join(', ')} data-testid={testId} className={styles.words}>
      {panel.text}
    </pre>
  );
}

// A headline over one code window, or two side by side for before and after (SW-1630 C1). The window is as tall as
// its code and sits at the top of the body. With a focus, lines light up as the steps come (reveal 'one-by-one') or
// from the start (reveal 'all'), and the rest dim. A callout shows from the start or, with reveal 'last', as the
// final step, which changes no line.
export function CodeLayout({ slots, step }: LayoutProps<'code'>) {
  const { kicker, headline, code, after, focus, reveal, callout } = slots;
  const ref = useRef<HTMLDivElement>(null);
  const tone = useWindowTone(ref);
  const panels = after === undefined ? [code] : [code, after];
  const size =
    codeFit({
      panels,
      width: BODY_WIDTH,
      height: callout === undefined ? BODY_HEIGHT : BODY_HEIGHT_WITH_CALLOUT,
    }) ?? FALLBACK_SIZE;
  const lines = Math.max(...panels.map((panel) => panel.text.split('\n').length));
  const height = BAR + lines * LINE_HEIGHT * size;
  const width = after === undefined ? BODY_WIDTH : (BODY_WIDTH - GAP) / 2;
  const lit = litAt(focus, reveal, step);
  return (
    <div data-testid="layout-code" ref={ref} className="sw-layout">
      <SlideHeading
        layout="code"
        kicker={kicker}
        headline={headline}
        emphasis={emphasisFor(slots, 'headline')}
      />
      <div data-testid="code-body" className={`sw-body ${styles.body}`}>
        <div aria-hidden="true" className={styles.windows}>
          {panels.map((panel, i) => (
            <div
              key={i}
              data-testid={i === 0 ? 'code-panel' : 'code-after-panel'}
              className={styles.window}
              style={{ width, height }}
            >
              {tone === undefined ? (
                <div data-drawing="pending" style={{ width, height }} />
              ) : (
                <CodeWindow
                  panel={panel}
                  width={width}
                  height={height}
                  fontSize={size}
                  tone={tone}
                  lit={i === 0 ? lit?.lines : undefined}
                  dim={i === 0 && lit !== undefined}
                />
              )}
            </div>
          ))}
        </div>
        <Words panel={code} testId="code-text" />
        {after !== undefined ? <Words panel={after} testId="code-after-text" /> : null}
        {lit !== undefined ? (
          <p aria-live="polite" data-testid="code-focus" className={styles.words}>
            {litInWords(lit.lines)}
          </p>
        ) : null}
        {callout !== undefined ? (
          <BodyCallout
            callout={callout}
            step={step}
            at={calloutStep(reveal === 'one-by-one' ? (focus?.length ?? 0) : 0, callout)}
          />
        ) : null}
      </div>
    </div>
  );
}
