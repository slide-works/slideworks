import type { ReactElement } from 'react';
import { ADMIN_TRANSLATIONS_TEST_IDS } from './testIds';
import type { AdminTranslationsPartProps } from './types';

// TODO: the every-pair-at-a-glance map of the view's routes and its legend replace this placeholder, which draws only its container.
export const EveryPairMap: (props: AdminTranslationsPartProps) => ReactElement = () => (
  <div data-testid={ADMIN_TRANSLATIONS_TEST_IDS.pairMap} />
);
