import { PinnedName, PinnedTable } from '../PinnedTable';
import { formatMs } from './formatSpeech';
import { ADMIN_SPEECH_TEST_IDS as IDS } from './testIds';
import type { AdminSpeechLatencyRow } from './types';

const AS_HEARD = 'As heard';

// Latency by (speech model, translation model) pair over the server's window. Times are medians (p50) and, for the
// stages that can stall, 95th percentiles (p95); "—" means that stage did not run for the pair.
export function LatencyTable({
  rows,
  windowLabel,
}: {
  rows: AdminSpeechLatencyRow[];
  windowLabel: string;
}) {
  return (
    <section aria-label="Latency by model pair" className="grid gap-2">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h3 className="text-meta font-semibold text-ink">Latency by model pair</h3>
        <span data-testid={IDS.windowLabel} className="text-meta text-ink-muted">
          {windowLabel}
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="panel px-4 py-3 text-meta text-ink-muted">No subtitle lines yet.</p>
      ) : (
        <PinnedTable label="Latency table" className="panel">
          <table data-testid={IDS.latency} className="w-full text-left text-meta">
            <thead className="text-ink-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  Speech model
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  Translation model
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Lines
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Speech p50
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Translate p50
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Translate p95
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Send p50
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Send p95
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Not translated
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={`${row.sttModelId}|${row.translateModelId ?? ''}`}
                  data-testid={IDS.latencyRow}
                  className="border-t border-edge"
                >
                  <th scope="row" className="px-3 py-2 font-medium text-ink">
                    <PinnedName>{row.sttModelId}</PinnedName>
                  </th>
                  <td className="px-3 py-2">{row.translateModelId ?? AS_HEARD}</td>
                  <td className="px-3 py-2 text-right">{row.lines}</td>
                  <td className="px-3 py-2 text-right">{formatMs(row.sttP50Ms)}</td>
                  <td className="px-3 py-2 text-right">{formatMs(row.translateP50Ms)}</td>
                  <td className="px-3 py-2 text-right">{formatMs(row.translateP95Ms)}</td>
                  <td className="px-3 py-2 text-right">{formatMs(row.sendP50Ms)}</td>
                  <td className="px-3 py-2 text-right">{formatMs(row.sendP95Ms)}</td>
                  <td className="px-3 py-2 text-right">{row.notTranslatedPercent}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </PinnedTable>
      )}
    </section>
  );
}
