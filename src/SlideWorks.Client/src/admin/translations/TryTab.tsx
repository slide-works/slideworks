import type { ReactElement } from 'react';
import { ADMIN_TRANSLATIONS_TEST_IDS } from './testIds';
import type { AdminTranslationsPartProps } from './types';

// TODO: the Try it form (pair, text, mode), its results and the footer replace this placeholder, which draws only its container.
export const TryTab: (props: AdminTranslationsPartProps) => ReactElement = () => (
  <div data-testid={ADMIN_TRANSLATIONS_TEST_IDS.tryTab} />
);
