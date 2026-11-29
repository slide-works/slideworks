import type { ReactElement } from 'react';
import { ADMIN_TRANSLATIONS_TEST_IDS } from './testIds';
import type { AdminTranslationsPartProps } from './types';

// TODO: the model cards (one per configured model: health, last-hour latency and calls, slots, glossary, endpoint and licence) replace this placeholder, which draws only its container.
export const ModelCards: (props: AdminTranslationsPartProps) => ReactElement = () => (
  <div data-testid={ADMIN_TRANSLATIONS_TEST_IDS.modelCards} />
);
