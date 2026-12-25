import styles from './GridBody.module.css';

const TONES = [styles.tone0, styles.tone1, styles.tone2, styles.tone3, styles.tone4];

// The colour of an idea's number, on the list and on the grid: five tones, repeating.
export const toneOf = (position: number) => TONES[position % TONES.length];
