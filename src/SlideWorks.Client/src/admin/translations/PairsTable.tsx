import type { ReactElement } from 'react';
import { ADMIN_TRANSLATIONS_TEST_IDS } from './testIds';
import type { AdminTranslationsPartProps } from './types';

// TODO: the language pair overrides table (add, change and remove rows, each with its warnings) and the no-overrides line replace this placeholder, which draws only its container.
export const PairsTable: (props: AdminTranslationsPartProps) => ReactElement = () => (
  <div data-testid={ADMIN_TRANSLATIONS_TEST_IDS.pairsTable} />
);
