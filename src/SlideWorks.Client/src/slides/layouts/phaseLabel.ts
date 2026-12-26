import type { TFunction } from 'i18next';
import type { PollPhase } from '../../polls/types';

// A round's state, as every live slide's footer words it.
export function phaseLabel(phase: PollPhase, t: TFunction): string {
  if (phase === 'draft') return t('Not open yet');
  return phase === 'open' ? t('Open', { context: 'state' }) : t('Closed', { context: 'state' });
}
