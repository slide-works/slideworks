import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { BackupScheduleInput, BackupScheduleView } from '../../api/types';
import type { BackupDraft } from './backupDraft';
import { Field } from './Field';
import { ADMIN_BACKUPS_TEST_IDS as IDS } from './testIds';
import { ADMIN_BACKUPS_API } from './useAdminBackups';

const TYPING_MS = 300;

const PRESETS = [
  { label: 'Every day 02:00', cron: '0 2 * * *', testId: IDS.presetDaily },
  { label: 'Every 6 hours', cron: '0 */6 * * *', testId: IDS.presetSixHours },
  { label: 'Sundays 02:00', cron: '0 2 * * 0', testId: IDS.presetSundays },
];

// The server's words for the typed schedule. The page's own data has them for its schedule; for any other they are
// asked for once typing stops, and an answer for older text is dropped.
function useScheduleWords(cron: string, known: BackupScheduleView): BackupScheduleView | null {
  const [answer, setAnswer] = useState<{ cron: string; words: BackupScheduleView } | null>(null);
  const ask = cron !== known.cron;
  useEffect(() => {
    if (!ask) return;
    let active = true;
    const timer = window.setTimeout(() => {
      const body: BackupScheduleInput = { cron };
      // A failed request leaves the hint empty; saving words a bad schedule itself.
      api.post<BackupScheduleView>(`${ADMIN_BACKUPS_API}/schedule`, body).then(
        (words) => active && setAnswer({ cron, words }),
        () => undefined,
      );
    }, TYPING_MS);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [ask, cron]);
  if (!ask) return known;
  return answer?.cron === cron ? answer.words : null;
}

function hintOf(words: BackupScheduleView | null, enabled: boolean) {
  if (words === null) return '';
  if (words.error !== null) return words.error;
  const next = enabled && words.next.length > 0 ? ` Next: ${words.next.join(', ')}.` : '';
  return words.text === null ? '' : `${words.text}.${next}`;
}

export function ScheduleFields({
  draft,
  schedule,
  change,
}: {
  draft: BackupDraft;
  schedule: BackupScheduleView;
  change(part: Partial<BackupDraft>): void;
}) {
  const words = useScheduleWords(draft.cron, schedule);
  const bad = words !== null && words.error !== null;
  return (
    <div className="panel grid grid-cols-1 gap-3 p-4">
      <h3 className="text-sm font-bold text-ink">When</h3>
      <label className="tap flex items-center gap-2 justify-self-start text-meta font-medium">
        <input
          type="checkbox"
          data-testid={IDS.enabled}
          checked={draft.enabled}
          onChange={(event) => change({ enabled: event.target.checked })}
        />
        Back up on a schedule
      </label>
      <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
        <Field
          label="Schedule (cron, UTC)"
          hint={
            <span className={bad ? 'text-bad' : undefined}>{hintOf(words, draft.enabled)}</span>
          }
          hintTestId={IDS.cronHint}
        >
          {(control) => (
            <input
              {...control}
              data-testid={IDS.cron}
              aria-invalid={bad || undefined}
              spellCheck={false}
              className="field w-full font-mono"
              value={draft.cron}
              onChange={(event) => change({ cron: event.target.value })}
            />
          )}
        </Field>
        <Field label="Keep the last" hint="Older backups are deleted after each new one. 1 to 365.">
          {(control) => (
            <input
              {...control}
              data-testid={IDS.keep}
              inputMode="numeric"
              className="field w-full"
              value={draft.keep}
              onChange={(event) => change({ keep: event.target.value })}
            />
          )}
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((preset) => (
          <button
            key={preset.cron}
            type="button"
            data-testid={preset.testId}
            className="btn-ghost"
            onClick={() => change({ cron: preset.cron })}
          >
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  );
}
