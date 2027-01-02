import { RESULTS_TEST_IDS as IDS } from './testIds';
import type { TalkSummary } from './types';

const label = (talk: TalkSummary) => `${talk.startedOn} · ${talk.joined} joined`;

// Which talk the page shows, and which ended talk it is compared with. There is no second list when no other talk has
// ended.
export function TalkPickers({
  talks,
  talk,
  compare,
  onTalk,
  onCompare,
}: {
  talks: TalkSummary[];
  talk: string;
  compare: string | null;
  onTalk: (id: string) => void;
  onCompare: (id: string | null) => void;
}) {
  const others = talks.filter((each) => !each.live && each.id !== talk);
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <label className="flex w-full min-w-0 flex-wrap items-center gap-2 text-meta text-ink-muted sm:w-auto">
        <span className="shrink-0">Talk</span>
        <select
          data-testid={IDS.talk}
          className="field min-w-0 flex-1 basis-40 pointer-coarse:min-h-11"
          value={talk}
          onChange={(event) => onTalk(event.target.value)}
        >
          {talks.map((each) => (
            <option key={each.id} value={each.id}>
              {label(each)}
            </option>
          ))}
        </select>
      </label>
      {others.length > 0 && (
        <label className="flex w-full min-w-0 flex-wrap items-center gap-2 text-meta text-ink-muted sm:w-auto">
          <span className="shrink-0">Compare with</span>
          <select
            data-testid={IDS.compare}
            className="field min-w-0 flex-1 basis-40 pointer-coarse:min-h-11"
            value={compare ?? ''}
            onChange={(event) => onCompare(event.target.value || null)}
          >
            <option value="">Nothing</option>
            {others.map((each) => (
              <option key={each.id} value={each.id}>
                {label(each)}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
