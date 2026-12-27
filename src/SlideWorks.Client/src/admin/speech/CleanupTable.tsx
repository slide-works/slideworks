import { PinnedName, PinnedTable } from '../PinnedTable';
import { formatMs } from './formatSpeech';
import { ADMIN_SPEECH_TEST_IDS as IDS } from './testIds';
import type { AdminCleanupRow } from './types';

// Line cleanup by cleanup model over the server's window: how long it took (p50, p95) and what became of the lines.
export function CleanupTable({ rows }: { rows: AdminCleanupRow[] }) {
  return (
    <section aria-label="Cleanup" className="grid gap-2">
      <h3 className="text-meta font-semibold text-ink">Cleanup</h3>
      {rows.length === 0 ? (
        <p data-testid={IDS.cleanupEmpty} className="panel px-4 py-3 text-meta text-ink-muted">
          No lines were cleaned in this period.
        </p>
      ) : (
        <PinnedTable label="Cleanup table" className="panel">
          <table data-testid={IDS.cleanup} className="w-full text-left text-meta">
            <thead className="text-ink-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Cleanup model
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Lines
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  p50
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  p95
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Cleaned
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Dropped
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Fell back
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.modelId} data-testid={IDS.cleanupRow} className="border-t border-edge">
                  <th scope="row" className="px-3 py-2 font-medium text-ink">
                    <PinnedName>{row.modelId}</PinnedName>
                  </th>
                  <td className="px-3 py-2 text-right">{row.lines}</td>
                  <td className="px-3 py-2 text-right">{formatMs(row.p50Ms)}</td>
                  <td className="px-3 py-2 text-right">{formatMs(row.p95Ms)}</td>
                  <td className="px-3 py-2 text-right">{row.cleanedPercent}%</td>
                  <td className="px-3 py-2 text-right">{row.droppedPercent}%</td>
                  <td className="px-3 py-2 text-right">{row.fallbackPercent}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </PinnedTable>
      )}
    </section>
  );
}
