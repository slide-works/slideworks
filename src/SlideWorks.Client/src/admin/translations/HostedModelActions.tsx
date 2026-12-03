import type { AdminModelCard, AdminTranslationsPartProps } from './types';

// The foot of an OpenRouter card: Remove and its confirm. A seam for now: it renders nothing, and the real actions
// replace it.
export const HostedModelActions: (
  props: AdminTranslationsPartProps & { card: AdminModelCard },
) => null = () => null;
