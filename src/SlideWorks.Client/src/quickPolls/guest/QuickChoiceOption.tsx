import { useId } from 'react';
import styles from '../../polls/guest/PollOptions.module.css';
import { useT } from '../../i18n/useT';
import letters from './QuickLetters.module.css';
import { quickOptionTestId, quickPercentTestId, quickYouTestId } from './testIds';

export type QuickChoiceOptionProps = {
  // The card's question: the radios' group name, and part of each radio's accessible name.
  questionId: string;
  // The option's 0-based position, the same index as picks.
  position: number;
  text: string;
  // The letter beside a typed text on A / B / C / D.
  letter?: string;
  // A large tile with its letter alone, for A / B / C / D with nothing typed.
  tile: boolean;
  checked: boolean;
  // The server holds this option as the guest's answer: the "You" mark.
  you: boolean;
  // A whole percentage, or null while the phone may not show counts.
  share: number | null;
  disabled: boolean;
  onToggle(position: number): void;
};

// One answer to tap: a label around a real radio, drawn as a row like a poll's option, or as a large letter tile.
export function QuickChoiceOption({
  questionId,
  position,
  text,
  letter,
  tile,
  checked,
  you,
  share,
  disabled,
  onToggle,
}: QuickChoiceOptionProps) {
  const id = useId();
  const t = useT();
  const described = [you && `${id}-you`, share !== null && `${id}-share`].filter(Boolean);
  const mark = you && (
    <em
      id={`${id}-you`}
      data-testid={quickYouTestId(position)}
      className={`${styles.mark} ${styles.you} relative z-1`}
    >
      {t('You')}
    </em>
  );

  return (
    <label className={tile ? `${styles.option} ${letters.tile}` : styles.option}>
      {share !== null && <span aria-hidden className={styles.bar} style={{ width: `${share}%` }} />}
      <input
        type="radio"
        name={questionId}
        data-testid={quickOptionTestId(position)}
        className={tile ? letters.radio : styles.radio}
        checked={checked}
        disabled={disabled}
        aria-labelledby={`${letter === undefined ? `${id}-text` : `${id}-name`} ${questionId}`}
        aria-describedby={described.length > 0 ? described.join(' ') : undefined}
        onChange={() => onToggle(position)}
      />
      {letter !== undefined && (
        <span aria-hidden className="relative z-1 font-head text-[15px] font-extrabold">
          {letter}
        </span>
      )}
      {letter !== undefined && (
        <span id={`${id}-name`} hidden>
          {`${letter}, ${text}`}
        </span>
      )}
      {tile ? (
        <>
          <span id={`${id}-text`} className={letters.letter}>
            {text}
          </span>
          {mark}
        </>
      ) : (
        <span className={styles.text}>
          <span id={`${id}-text`}>{text}</span>
          {mark && <span className={styles.marks}>{mark}</span>}
        </span>
      )}
      {share !== null && (
        <span
          id={`${id}-share`}
          data-testid={quickPercentTestId(position)}
          className={styles.percent}
        >
          {`${share}%`}
        </span>
      )}
    </label>
  );
}
