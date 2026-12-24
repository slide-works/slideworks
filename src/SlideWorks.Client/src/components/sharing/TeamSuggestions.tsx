import { useEffect, useRef } from 'react';
import type { TeamRowView } from '../../api/types';
import { countOf } from './countOf';
import { TeamIcon } from './TeamIcon';

type TeamSuggestionsProps = {
  id: string;
  directoryName: string;
  teams: TeamRowView[];
  // The ids already on the share list.
  added: string[];
  active: number;
  onPick(team: TeamRowView): void;
};

export const optionId = (listId: string, index: number) => `${listId}-${index}`;

// The teams that match, under the field. Focus stays in the field, which names the active option.
export function TeamSuggestions({
  id,
  directoryName,
  teams,
  added,
  active,
  onPick,
}: TeamSuggestionsProps) {
  const activeRef = useRef<HTMLButtonElement>(null);
  // A block body: scrollIntoView can return a promise, which React would take for the effect's cleanup.
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <div
      data-testid="sharing-suggestions"
      className="overflow-hidden rounded-lg border border-edge-strong bg-panel shadow-sm"
    >
      <p className="border-b border-edge bg-panel-2 px-2.5 py-1.5 text-xs text-ink-muted">
        From {directoryName}
      </p>
      <div id={id} role="listbox" aria-label="Teams" className="max-h-56 overflow-y-auto">
        {teams.map((team, index) => (
          <button
            key={team.id}
            ref={index === active ? activeRef : undefined}
            id={optionId(id, index)}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={index === active}
            data-testid="sharing-suggestion"
            className={`flex w-full items-center gap-2.5 border-edge px-2.5 py-1.5 text-left text-meta text-ink not-first:border-t hover:bg-accent-soft ${index === active ? 'bg-accent-soft' : ''}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onPick(team)}
          >
            <TeamIcon />
            <b className="min-w-0 [overflow-wrap:anywhere]">{team.name}</b>
            <span className="ml-auto text-xs whitespace-nowrap text-ink-muted">
              {added.includes(team.id) ? 'Added' : countOf(team.people, 'person', 'people')}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
