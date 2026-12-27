import { languageOf } from '../../../../translations/languages';
import { PinnedTable } from '../../../PinnedTable';
import { TRANSLATION_LOG_TALK_TEST_IDS as IDS } from './testIds';
import type { TranslationLogDelivery, TranslationLogLine, TranslationLogTalkView } from './types';

const NONE = '—';
const CELL = 'px-3 py-2 align-top whitespace-pre-wrap break-words';

type TalkTableProps = {
  view: TranslationLogTalkView;
  // The "Show models and timings" toggle: adds the model and timing lines.
  showModels: boolean;
};

// One talk's lines side by side (C6): #, Time, Slide, Heard, Cleaned, then a column per language in the view's order.
// Every text is plain text. Long lines wrap; the panel scrolls sideways under a pinned #.
export function TalkTable({ view, showModels }: TalkTableProps) {
  return (
    <PinnedTable label="Talk lines" className="panel">
      <table data-testid={IDS.table} className="w-full border-collapse text-meta">
        <thead>
          <tr className="text-left text-ink-muted">
            {['#', 'Time', 'Slide', 'Heard', 'Cleaned'].map((label) => (
              <th key={label} scope="col" className="px-3 py-2 font-semibold">
                {label}
              </th>
            ))}
            {view.languages.map((code) => (
              <th key={code} scope="col" className="px-3 py-2 font-semibold">
                {languageOf(code)?.name ?? code}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.lines.map((line) => (
            <tr key={line.seq} data-testid={IDS.row} className="border-t border-edge">
              <td className={`${CELL} font-mono`}>{line.seq}</td>
              <td className={`${CELL} font-mono`}>{line.at}</td>
              <td className={`${CELL} font-mono`}>{line.slide}</td>
              <td data-testid={IDS.heard} className={`${CELL} min-w-48`}>
                {line.heard ?? NONE}
              </td>
              <CleanedCell line={line} showModels={showModels} />
              {view.languages.map((code) => (
                <DeliveryCell
                  key={code}
                  delivery={line.deliveries.find((d) => d.lang === code)}
                  showModels={showModels}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </PinnedTable>
  );
}

function CleanedCell({ line, showModels }: { line: TranslationLogLine; showModels: boolean }) {
  return (
    <td data-testid={IDS.cleaned} className={`${CELL} min-w-48`}>
      <div>{line.cleaned ?? NONE}</div>
      {line.revised !== null && (
        <div data-testid={IDS.revised} className="mt-1 text-ink-muted">
          Revised: {line.revised}
        </div>
      )}
      {showModels && line.cleanupOutcome !== null && (
        <div data-testid={IDS.cleanupOutcome} className="mt-1 font-mono text-xs text-ink-faint">
          {line.cleanupOutcome}
        </div>
      )}
    </td>
  );
}

function DeliveryCell({
  delivery,
  showModels,
}: {
  delivery: TranslationLogDelivery | undefined;
  showModels: boolean;
}) {
  if (delivery === undefined) {
    return (
      <td data-testid={IDS.delivery} className={`${CELL} min-w-48`}>
        {NONE}
      </td>
    );
  }
  const text =
    delivery.outcome === 'translated'
      ? (delivery.text ?? NONE)
      : `Not translated (${delivery.outcome})`;
  return (
    <td data-testid={IDS.delivery} className={`${CELL} min-w-48`}>
      <div>{text}</div>
      {showModels && (
        <div data-testid={IDS.deliveryModel} className="mt-1 font-mono text-xs text-ink-faint">
          {delivery.model === null
            ? `As heard · ${delivery.sendMs} ms send`
            : `${delivery.model} · ${delivery.translateMs} ms`}
        </div>
      )}
    </td>
  );
}
