import type { CSSProperties } from 'react';
import type { IdeaTone } from './tones';

// An idea's colours as the custom properties GridBody.module.css draws with.
export const toneStyle = ({ token, inkToken }: IdeaTone) =>
  ({
    '--disc': `var(--sw-${token})`,
    '--disc-ink': `var(--sw-${inkToken})`,
  }) as CSSProperties;
