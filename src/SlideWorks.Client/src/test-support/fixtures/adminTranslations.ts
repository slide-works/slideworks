// The admin translations page's fixtures (SW-943 K10): the three samples from src/contracts/screens (the base view, the
// OpenRouter one as `withOpenRouter`, and Try it's answer) and four named variants of the view. Wave-1 tasks never edit this file; a variant only one spec
// needs lives in that spec.
//
// The sample: Hy-MT2 (the default, up, every language including yue) and TranslateGemma (down, no yue); en-ja and en-th
// on TranslateGemma, so they fall back to the default; en-vi on a model no longer in the config; en-yue on Hy-MT2, the
// same as the default. Each variant below is that view with its routes and rows set as the server would send them
// (K4's rules); nothing here is worked out by the client.
import type {
  AdminModelCard,
  AdminPairRow,
  AdminRouteCell,
  AdminTranslationsView,
} from '../../admin/translations/types';
import { adminTranslations, adminTranslationsOpenRouter, adminTranslationsTry } from './screens';

export { adminTranslations, adminTranslationsTry };
export const withOpenRouter = adminTranslationsOpenRouter;

const HY_MT2 = 'hy-mt2-1.8b';
const TRANSLATE_GEMMA = 'translategemma-4b';

const sample = (): AdminTranslationsView => structuredClone(adminTranslations);

const isPair = (cell: { a: string; b: string }, a: string, b: string) =>
  cell.a === a && cell.b === b;

// Every route cell as the default would give it, then the cells listed in `except` as given.
function routes(
  view: AdminTranslationsView,
  everyCell: Omit<AdminRouteCell, 'a' | 'b'>,
  except: AdminRouteCell[] = [],
): AdminRouteCell[] {
  return view.routes.map(
    (cell) => except.find((one) => isPair(one, cell.a, cell.b)) ?? { ...cell, ...everyCell },
  );
}

function row(view: AdminTranslationsView, a: string, b: string): AdminPairRow {
  const found = view.pairs.find((pair) => isPair(pair, a, b));
  if (found === undefined) throw new Error(`The sample has no ${a}/${b} row`);
  return found;
}

function card(view: AdminTranslationsView, id: string): AdminModelCard {
  const found = view.models.find((model) => model.id === id);
  if (found === undefined) throw new Error(`The sample has no ${id} card`);
  return found;
}

// No models in the server config: no default, every catalogue code missing, no rows, and nothing translates any pair.
export const noModels: AdminTranslationsView = (() => {
  const view = sample();
  return {
    ...view,
    models: [],
    defaultModelId: null,
    defaultMissing: view.languages.map((language) => language.code),
    pairs: [],
    routes: routes(view, { modelId: null, kind: 'none', reason: 'noModel' }),
  };
})();

// The default (Hy-MT2) is down and TranslateGemma is back up: the TranslateGemma rows work as overrides, the en-yue row
// on Hy-MT2 and every pair without a row are not translated (model down), and en-vi's removed model has nothing to fall
// back to (no model).
export const defaultDown: AdminTranslationsView = (() => {
  const view = sample();
  const hy = card(view, HY_MT2);
  const gemma = card(view, TRANSLATE_GEMMA);
  hy.health = 'down';
  hy.healthLabel = 'Unreachable for 2 min';
  hy.slotsBusy = 0;
  gemma.health = 'up';
  gemma.healthLabel = 'Reachable';
  for (const pair of [row(view, 'en', 'ja'), row(view, 'en', 'th')]) {
    pair.modelUp = true;
    pair.effectiveModelId = TRANSLATE_GEMMA;
    pair.effectiveKind = 'override';
  }
  const vi = row(view, 'en', 'vi');
  vi.effectiveModelId = null;
  vi.effectiveKind = 'none';
  const yue = row(view, 'en', 'yue');
  yue.modelUp = false;
  yue.effectiveModelId = null;
  yue.effectiveKind = 'none';
  view.routes = routes(view, { modelId: HY_MT2, kind: 'none', reason: 'modelDown' }, [
    { a: 'en', b: 'ja', modelId: TRANSLATE_GEMMA, kind: 'override', reason: 'ok' },
    { a: 'en', b: 'th', modelId: TRANSLATE_GEMMA, kind: 'override', reason: 'ok' },
    { a: 'en', b: 'vi', modelId: null, kind: 'none', reason: 'noModel' },
    { a: 'en', b: 'yue', modelId: HY_MT2, kind: 'none', reason: 'modelDown' },
  ]);
  return view;
})();

// No pair overrides: the default translates every pair.
export const noOverrides: AdminTranslationsView = (() => {
  const view = sample();
  return {
    ...view,
    pairs: [],
    routes: routes(view, { modelId: HY_MT2, kind: 'default', reason: 'ok' }),
  };
})();

// One row, en-vi, whose model is no longer in the server config: the default translates it until it is changed or
// removed (D12). Every other pair goes to the default.
export const removedModelRow: AdminTranslationsView = (() => {
  const view = sample();
  const vi = row(view, 'en', 'vi');
  return {
    ...view,
    pairs: [vi],
    routes: routes(view, { modelId: HY_MT2, kind: 'default', reason: 'ok' }, [
      { a: 'en', b: 'vi', modelId: HY_MT2, kind: 'fallbackToDefault', reason: 'ok' },
    ]),
  };
})();
