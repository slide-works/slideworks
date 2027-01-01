import { useRef, type CSSProperties } from 'react';
import { useT } from '../../i18n/useT';
import { useOpenResponseScreen } from '../../openResponses/OpenResponseScreenLive';
import type { CloudWord } from '../../openResponses/types';
import { ClockRing } from '../../time/slides/ClockRing';
import { SlideHeading } from '../blocks/SlideHeading';
import type { LayoutProps } from '../slots';
import { OpenResponseFoot, OpenResponseJoin } from './OpenResponseChrome';
import timing from './timedHeading.module.css';
import { useBoxSize, usePackedWords, wordStyle } from './usePackedWords';
import chrome from './PollLayout.module.css';

const NO_WORDS: readonly CloudWord[] = [];

const BOX: CSSProperties = { height: '100%', fontFamily: 'var(--sw-font-head)' };

// The word-cloud slide (light, SW-8): the question the room answers on their phones, and below it the round's words
// from OpenResponseScreenLive, hidden ones already left out, sized by their count and packed inside the body (SW-606).
// Each word's ink comes from the palette and, with turn 'some', about one in three is turned on its side. Anyone it gives
// no round to, such as a viewer who cannot present, sees the question only.
export function WordCloudLayout({ slots }: LayoutProps<'word-cloud'>) {
  const t = useT();
  const screen = useOpenResponseScreen();
  const words = screen?.type === 'wordCloud' ? screen.words : NO_WORDS;
  const box = useRef<HTMLDivElement>(null);
  const size = useBoxSize(box);
  const { packed, settled, failed } = usePackedWords(box, size, words, slots.turn === 'some');
  const clock = screen?.clock;
  const heading = <SlideHeading layout="word-cloud" headline={slots.question} />;
  return (
    <div data-testid="layout-word-cloud" className={`sw-layout ${chrome.poll}`}>
      <OpenResponseJoin />
      {/* The band is a new parent, so the headline is fitted again when the ring comes or goes. */}
      {clock ? <div className={timing.band}>{heading}</div> : heading}
      <div
        data-testid="word-cloud-body"
        className="sw-body"
        data-packed={settled ? 'true' : undefined}
        data-pack-error={failed ? 'true' : undefined}
      >
        <div ref={box} style={BOX}>
          {screen?.phase === 'open' && words.length === 0 && (
            <p data-testid="word-cloud-waiting" className={chrome.waiting}>
              {t('Answer on your phone. Words show here.')}
            </p>
          )}
          {words.length > 0 && size !== null && (
            <svg
              role="list"
              aria-label={t('Words for: {question}', { question: slots.question })}
              width={size.width}
              height={size.height}
              viewBox={`${-size.width / 2} ${-size.height / 2} ${size.width} ${size.height}`}
              style={{ display: 'block' }}
            >
              {packed.map((word, index) => (
                <text
                  key={word.text}
                  role="listitem"
                  data-testid={`word-cloud-word-${index}`}
                  textAnchor="middle"
                  transform={`translate(${word.x} ${word.y}) rotate(${word.rotate})`}
                  style={wordStyle(word)}
                >
                  {word.text}
                </text>
              ))}
            </svg>
          )}
        </div>
      </div>
      <OpenResponseFoot screen={screen} />
      {clock ? <ClockRing clock={clock} /> : null}
    </div>
  );
}
