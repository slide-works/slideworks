import { useT } from '../../i18n/useT';
import { useOpenResponseScreen } from '../../openResponses/OpenResponseScreenLive';
import { ClockRing } from '../../time/slides/ClockRing';
import { SlideHeading } from '../blocks/SlideHeading';
import type { LayoutProps } from '../slots';
import timing from './timedHeading.module.css';
import styles from './OpenTextLayout.module.css';

// The open-text slide (light, SW-8): the question, and the room's answers in number order. The answers come from the
// live screen (hidden ones already left out), never from the slots. With no live round the body stays empty.
export function OpenTextLayout({ slots }: LayoutProps<'open-text'>) {
  const t = useT();
  const screen = useOpenResponseScreen();
  const answers =
    screen?.type === 'openText'
      ? [...screen.answers].sort((left, right) => left.number - right.number)
      : [];

  const clock = screen?.clock;
  const heading = <SlideHeading layout="open-text" headline={slots.question} />;
  return (
    <div
      data-testid="layout-open-text"
      className={clock ? `sw-layout ${timing.timed}` : 'sw-layout'}
    >
      {/* The band is a new parent, so the headline is fitted again when the ring comes or goes. */}
      {clock ? <div className={timing.band}>{heading}</div> : heading}
      <div data-testid="open-text-body" className={`sw-body ${styles.body}`}>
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
      {clock ? <ClockRing clock={clock} /> : null}
    </div>
  );
}
