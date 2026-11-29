import type { ReactElement } from 'react';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import type { AdminRouteCell, AdminTranslationsPartProps } from './types';

const CELL_CLASS =
  'h-6 min-w-6 rounded-sm border focus-visible:outline-2 focus-visible:outline-accent';
const OVERRIDE_CLASS = `${CELL_CLASS} border-accent bg-accent`;
const DEFAULT_CLASS = `${CELL_CLASS} border-ok bg-ok-soft`;
const NONE_CLASS = `${CELL_CLASS} border-bad bg-bad-soft`;

const pairKey = (a: string, b: string) => `${a}\u0000${b}`;

function cellClass(cell: AdminRouteCell): string {
  if (cell.kind === 'override') return OVERRIDE_CLASS;
  return cell.kind === 'none' ? NONE_CLASS : DEFAULT_CLASS;
}

const LEGEND = [
  { label: 'Override', swatch: OVERRIDE_CLASS },
  { label: 'Default', swatch: DEFAULT_CLASS },
  { label: 'Not translated or model down', swatch: NONE_CLASS },
];

// Every pair at a glance (K9 routes): an n x n grid over the catalogue, one cell per pair in both directions, coloured
// by how the server routes it. The client never routes; it draws the cells it is sent.
export function EveryPairMap({ view }: AdminTranslationsPartProps): ReactElement {
  const cells = new Map<string, AdminRouteCell>();
  for (const cell of view.routes) {
    cells.set(pairKey(cell.a, cell.b), cell);
    cells.set(pairKey(cell.b, cell.a), cell);
  }
  const names = new Map(view.models.map((model) => [model.id, model.displayName]));
  const tooltip = (cell: AdminRouteCell, a: string, b: string): string => {
    const first = view.languages.find((language) => language.code === a)?.englishName ?? a;
    const second = view.languages.find((language) => language.code === b)?.englishName ?? b;
    const model = cell.modelId === null || cell.kind === 'none' ? null : names.get(cell.modelId);
    return `${first} ↔ ${second}: ${model ?? 'not translated'}`;
  };

  return (
    <section data-testid={IDS.pairMap} className="panel grid gap-3 px-4 py-4">
      <h2 className="text-meta font-semibold text-ink">Every pair at a glance</h2>
      <div
        className="grid w-fit gap-1 text-meta text-ink-muted"
        style={{
          gridTemplateColumns: `repeat(${view.languages.length + 1}, minmax(1.5rem, auto))`,
        }}
      >
        <span aria-hidden="true" />
        {view.languages.map((language) => (
          <span key={language.code} aria-hidden="true" className="text-center">
            {language.code}
          </span>
        ))}
        {view.languages.map((row) => (
          <MapRow key={row.code} code={row.code} view={view} cells={cells} tooltip={tooltip} />
        ))}
      </div>
      <ul data-testid={IDS.pairMapLegend} className="flex flex-wrap gap-4 text-meta text-ink-muted">
        {LEGEND.map((item) => (
          <li key={item.label} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={`inline-block size-3 rounded-sm border ${item.swatch}`}
            />
            {item.label}
          </li>
        ))}
      </ul>
    </section>
  );
}

type MapRowProps = {
  code: string;
  view: AdminTranslationsPartProps['view'];
  cells: Map<string, AdminRouteCell>;
  tooltip: (cell: AdminRouteCell, a: string, b: string) => string;
};

function MapRow({ code, view, cells, tooltip }: MapRowProps): ReactElement {
  return (
    <>
      <span aria-hidden="true" className="pr-1 text-right">
        {code}
      </span>
      {view.languages.map((column) => {
        const cell = cells.get(pairKey(code, column.code));
        if (code === column.code || cell === undefined) {
          return <span key={column.code} aria-hidden="true" />;
        }
        const text = tooltip(cell, code, column.code);
        return (
          <button
            key={column.code}
            type="button"
            data-testid={IDS.pairMapCell}
            className={cellClass(cell)}
            title={text}
            aria-label={text}
          />
        );
      })}
    </>
  );
}
