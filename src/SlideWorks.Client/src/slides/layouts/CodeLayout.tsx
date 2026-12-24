import { useLayoutEffect, useRef, useState } from 'react';
import { CodeWindow, LANGUAGE_NAMES, changesInWords } from '../../drawings/CodeWindow';
import { codeFit, lineHeightRatio, panelGap, windowBar } from '../../drawings/codeFit';
import { readPaper, windowToneFor } from '../../drawings/tokens';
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
// The type size when the code does not fit (a browser without Intl.Segmenter counts a combining mark as a column).
const FALLBACK_SIZE = 24;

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
    const next = windowToneFor(readPaper(ref.current, surface));
    setTone((previous) => (previous === next ? previous : next));
  });
  return tone;
}

// The panel in words for a screen reader, in the words the window's own label uses: its label, file and language, then
// the lines added and removed.
function Words({ panel, testId }: { panel: CodePanel; testId: string }) {
  const name = [
    panel.label,
    panel.file,
    `${LANGUAGE_NAMES[panel.language]} code`,
    ...changesInWords(panel),
  ].filter((part) => part !== undefined);
  return (
    <pre
      role="group"
      aria-label={name.join(', ')}
      data-testid={testId}
      data-check-size="designed"
      className={styles.words}
    >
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
  const height = windowBar + lines * lineHeightRatio * size;
  const width = after === undefined ? BODY_WIDTH : (BODY_WIDTH - panelGap) / 2;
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
        {focus !== undefined && focus.length > 0 ? (
          // Mounted, and empty, from step 0, so a screen reader hears the text arrive: a live region is read when its
          // text changes, not when it appears with its text.
          <p
            aria-live="polite"
            data-testid="code-focus"
            data-check-size="designed"
            className={styles.words}
          >
            {lit === undefined ? '' : litInWords(lit.lines)}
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
