import type { DeckAccessLevel } from '../../api/types';
import { accessLabel } from './accessLabel';

// Can edit on green, Can view on grey, on the deck page and in Shared with you.
export function AccessPill({ access, testId }: { access: DeckAccessLevel; testId: string }) {
  return (
    <span
      data-testid={testId}
      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
        access === 'write' ? 'bg-ok-soft text-ok' : 'bg-panel-2 text-ink'
      }`}
    >
      {accessLabel(access)}
    </span>
  );
}
