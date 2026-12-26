import type { ReactElement } from 'react';
import { modelColour, modelLetters } from './modelColours';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';
import type {
  AdminLanguage,
  AdminRouteCell,
  AdminTranslationsPartProps,
  AdminTranslationsView,
} from './types';

const CELL_CLASS =
  'flex size-6 items-center justify-center rounded-sm border text-[10px] font-bold text-white focus-visible:outline-2 focus-visible:outline-accent';
const NONE_CLASS = 'border-bad bg-bad-soft';
const FALLBACK_CLASS = 'outline-2 -outline-offset-2 outline-warn';

// Codes too long for a column head.
const SHORT_CODES: Record<string, string> = { 'zh-Hans': 'SC', 'zh-Hant': 'TC' };

const pairKey = (a: string, b: string) => `${a}\u0000${b}`;

function cellClass(view: AdminTranslationsView, cell: AdminRouteCell): string {
  if (cell.kind === 'none') return NONE_CLASS;
  const colour = modelColour(view.models, cell.modelId)!;
  if (cell.kind === 'override') return colour.solid;
  return cell.kind === 'fallbackToDefault' ? `${colour.soft} ${FALLBACK_CLASS}` : colour.soft;
}

// One entry for each way a cell on this map is drawn.
function legend(
  view: AdminTranslationsView,
): { label: string; swatch: string; letter?: string }[] {
  const letters = modelLetters(view.models);
  const entries: ReturnType<typeof legend> = view.models.flatMap((model) => {
    const colour = modelColour(view.models, model.id)!;
    const has = (override: boolean) =>
      view.routes.some(
        (cell) =>
          cell.kind !== 'none' &&
          cell.modelId === model.id &&
          (cell.kind === 'override') === override,
      );
    return [
      ...(has(false) ? [{ label: `${model.displayName}, default`, swatch: colour.soft }] : []),
      ...(has(true)
        ? [
            {
              label: `${model.displayName}, override`,
              swatch: colour.solid,
              letter: letters.get(model.id),
            },
          ]
        : []),
    ];
  });
  entries.push({ label: 'Not translated or model down', swatch: NONE_CLASS });
  if (view.routes.some((cell) => cell.kind === 'fallbackToDefault'))
    entries.push({
      label: 'Row’s model missing or down, default used',
      swatch: `border-edge ${FALLBACK_CLASS}`,
    });
  return entries;
}

// Every pair at a glance (K9 routes): each unordered pair of the catalogue once, in the upper triangle, coloured by the
// model the server routes it to. The client never routes; it draws the cells it is sent.
export function EveryPairMap({ view }: AdminTranslationsPartProps): ReactElement {
  const cells = new Map<string, AdminRouteCell>();
  for (const cell of view.routes) {
    cells.set(pairKey(cell.a, cell.b), cell);
    cells.set(pairKey(cell.b, cell.a), cell);
  }
  const names = new Map(view.models.map((model) => [model.id, model.displayName]));
  const tooltip = (cell: AdminRouteCell, first: AdminLanguage, second: AdminLanguage): string => {
    const pair = `${first.englishName} ↔ ${second.englishName}`;
    if (cell.kind === 'none') return `${pair}: not translated`;
    const model = cell.modelId === null ? undefined : names.get(cell.modelId);
    if (model === undefined) {
      throw new Error(`Route ${cell.a}/${cell.b} (${cell.kind}) names no configured model`);
    }
    return `${pair}: ${model}`;
  };

  return (
    <section data-testid={IDS.pairMap} className="panel grid grid-cols-1 gap-3 px-4 py-3">
      <h2 className="text-meta font-semibold text-ink">Every pair at a glance</h2>
      <div className="relative overflow-x-auto">
        <div
          className="grid w-fit gap-0.5 p-0.5 text-[11px] text-ink-muted"
          style={{ gridTemplateColumns: `auto repeat(${view.languages.length}, 1.75rem)` }}
        >
          <span aria-hidden="true" />
          {view.languages.map((language) => (
            <span key={language.code} aria-hidden="true" className="text-center uppercase">
              {SHORT_CODES[language.code] ?? language.code}
            </span>
          ))}
          {view.languages.map((row, index) => (
            <MapRow
              key={row.code}
              row={row}
              index={index}
              view={view}
              cells={cells}
              tooltip={tooltip}
            />
          ))}
        </div>
      </div>
      <ul data-testid={IDS.pairMapLegend} className="flex flex-wrap gap-4 text-meta text-ink-muted">
        {legend(view).map((item) => (
          <li key={item.label} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={`flex size-4 items-center justify-center rounded-sm border text-[10px] font-bold text-white ${item.swatch}`}
            >
              {item.letter}
            </span>
            {item.label}
          </li>
        ))}
      </ul>
    </section>
  );
}

type MapRowProps = {
  row: AdminLanguage;
  index: number;
  view: AdminTranslationsView;
  cells: Map<string, AdminRouteCell>;
  tooltip: (cell: AdminRouteCell, first: AdminLanguage, second: AdminLanguage) => string;
};

function MapRow({ row, index, view, cells, tooltip }: MapRowProps): ReactElement {
  const letters = modelLetters(view.models);
  return (
    <>
      <span aria-hidden="true" className="self-center pr-1 text-right whitespace-nowrap">
        {row.englishName}
      </span>
      {view.languages.map((column, at) => {
        if (at <= index) {
          return <span key={column.code} aria-hidden="true" />;
        }
        const cell = cells.get(pairKey(row.code, column.code));
        if (cell === undefined) {
          throw new Error(`No route cell for ${row.code}/${column.code}`);
        }
        const text = tooltip(cell, row, column);
        return (
          <span
            key={column.code}
            role="img"
            tabIndex={0}
            data-testid={IDS.pairMapCell}
            data-kind={cell.kind}
            className={`${CELL_CLASS} justify-self-center ${cellClass(view, cell)}`}
            title={text}
            aria-label={text}
          >
            {cell.kind === 'override' && letters.get(cell.modelId!)}
          </span>
        );
      })}
    </>
  );
}
