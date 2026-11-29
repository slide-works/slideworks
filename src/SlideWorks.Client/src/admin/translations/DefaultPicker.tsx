import type { ReactElement } from 'react';
import { ADMIN_TRANSLATIONS_TEST_IDS } from './testIds';
import type { AdminTranslationsPartProps } from './types';

// TODO: the default model select, its Saved note, the missing-languages warning and the refusal message replace this placeholder, which draws only its container.
export const DefaultPicker: (props: AdminTranslationsPartProps) => ReactElement = () => (
  <div data-testid={ADMIN_TRANSLATIONS_TEST_IDS.defaultPicker} />
);
