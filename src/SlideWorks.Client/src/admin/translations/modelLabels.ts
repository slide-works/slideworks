import type { AdminModelCard } from './types';

// The text of a model in a dropdown (D10): an OpenRouter model says so, because live speech leaves the server for it.
export function modelOptionLabel(card: Pick<AdminModelCard, 'displayName' | 'adapter'>): string {
  return card.adapter === 'openRouter' ? `${card.displayName} · OpenRouter` : card.displayName;
}
