import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useT } from '../../i18n/useT';
import { useOpenResponseScreen } from '../../openResponses/OpenResponseScreenLive';
import { ClockRing } from '../../time/slides/ClockRing';
import { SlideHeading } from '../blocks/SlideHeading';
import type { LayoutProps } from '../slots';
import type { RoomEvent } from '../../openResponses/useOpenResponse';
import { OpenResponseFoot, OpenResponseJoin } from './OpenResponseChrome';
import timing from './timedHeading.module.css';
import styles from './OpenTextLayout.module.css';
import chrome from './PollLayout.module.css';

// Hides the oldest answers until the newest fit in the box, and returns how many it hid. It measures in layout px, so
// the player's scaling doesn't change it, and again once a late font has loaded.
function useNewestThatFit(box: RefObject<HTMLElement | null>, screen: RoomEvent | null): number {
  const [hidden, setHidden] = useState(0);
  useLayoutEffect(() => {
    const element = box.current;
    if (element === null) return;
    let active = true;
    const fit = () => {
      if (!active) return;
      const items = [...element.querySelectorAll('li')];
      for (const item of items) item.hidden = false;
      // Every height is read once, with all answers showing, and the older ones are then hidden in one go: measuring
      // after each would lay the wall out again for every answer.
      const room = element.clientHeight;
      const wall = items[0]?.parentElement?.offsetHeight ?? 0;
      const tops = items.map((item) => item.offsetTop);
      let first = 0;
      while (room > 0 && first < items.length - 1 && wall - (tops[first]! - tops[0]!) > room)
        first++;
      for (const item of items.slice(0, first)) item.hidden = true;
      setHidden(first);
      if (document.fonts.status === 'loading') void document.fonts.ready.then(fit);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [box, screen]);
  return hidden;
}

// The open-text slide (light, SW-8): the question, and the room's answers in number order. The answers come from the
// live screen (hidden ones already left out), never from the slots. With no live round the body stays empty. A wall too
// long for the body shows the newest answers, and the foot says how many of them.
export function OpenTextLayout({ slots }: LayoutProps<'open-text'>) {
  const t = useT();
  const screen = useOpenResponseScreen();
  const answers =
    screen?.type === 'openText'
      ? [...screen.answers].sort((left, right) => left.number - right.number)
      : [];
  const body = useRef<HTMLDivElement>(null);
  const older = useNewestThatFit(body, screen);

  const clock = screen?.clock;
  const heading = <SlideHeading layout="open-text" headline={slots.question} />;
  return (
    <div data-testid="layout-open-text" className={`sw-layout ${chrome.poll}`}>
      <OpenResponseJoin />
      {/* The band is a new parent, so the headline is fitted again when the ring comes or goes. */}
      {clock ? <div className={timing.band}>{heading}</div> : heading}
      <div ref={body} data-testid="open-text-body" className={`sw-body ${styles.body}`}>
        {screen?.phase === 'open' && answers.length === 0 && (
          <p data-testid="open-text-waiting" className={chrome.waiting}>
            {t('Answer on your phone. Answers show here.')}
          </p>
        )}
        {answers.length > 0 && (
          <ol data-testid="open-text-wall" className={styles.wall} aria-label={t('Answers')}>
            {answers.map((answer) => (
              <li key={answer.number} data-testid="open-text-answer" className={styles.answer}>
                <span data-testid="open-text-number" className={styles.number}>
                  {answer.number}
                </span>
                <p data-testid="open-text-text" className={styles.text} dir="auto">
                  {answer.text}
                </p>
              </li>
            ))}
          </ol>
        )}
      </div>
      <OpenResponseFoot
        screen={screen}
        note={
          older > 0
            ? t('Showing the latest {shown} of {total}', {
                shown: answers.length - older,
                total: answers.length,
              })
            : null
        }
      />
      {clock ? <ClockRing clock={clock} /> : null}
    </div>
  );
}
