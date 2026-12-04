// The admin translations page's wire shapes (SW-943 K9), mirrored by hand from the server's records in
// Features/TranslationEngine. Not in api/types.ts, which is becoming re-exports of the core. Enums are camelCase
// strings; times are whole milliseconds; every label is worded on the server.

export type ModelAdapter = 'hyMt2' | 'translateGemma' | 'openRouter';

export type ModelHealthState = 'unknown' | 'up' | 'down';

export type RouteKind = 'override' | 'default' | 'fallbackToDefault' | 'none' | 'forced';

export type RouteReason = 'ok' | 'noModel' | 'modelDown';

export type TranslationOutcome =
  'translated' | 'notSupported' | 'timedOut' | 'unreachable' | 'notConfigured';

// GET /api/admin/translations, and the answer to every write.
export type AdminTranslationsView = {
  models: AdminModelCard[];
  defaultModelId: string | null;
  // The catalogue codes the default model doesn't list; every code when there is no default.
  defaultMissing: string[];
  // The whole catalogue, in catalogue order.
  languages: AdminLanguage[];
  pairs: AdminPairRow[];
  // One per unordered pair of catalogue languages, a < b, after overrides, the default and live health.
  routes: AdminRouteCell[];
  // Whether the server has Translation__OpenRouter__ApiKey set.
  openRouterKeySet: boolean;
  // One per live OpenRouter model, in `models` order.
  openRouterModels: AdminOpenRouterModel[];
  // Each removed OpenRouter model that a live pair row still names.
  removedModels: AdminRemovedModel[];
  // Caption debug: while on, translated captions carry the text they came from, and the big screen and the guest strip
  // show the two side by side.
  captionDebug: boolean;
};

// What an OpenRouter card shows beyond AdminModelCard. The words are the server's.
export type AdminOpenRouterModel = {
  id: string;
  // The model's name at OpenRouter, such as google/gemini-2.5-flash-lite.
  remoteModel: string;
  // Sent with provider.data_collection = deny.
  denyDataCollection: boolean;
  // Sent with reasoning.enabled = false.
  reasoningOff: boolean;
  // "$8.42" or "No limit"; null until a key check has answered.
  creditLeft: string | null;
  // What an admin can do about why it is down; null when nothing.
  healthHint: string | null;
  addedLabel: string;
  // Null when the adder is unknown.
  addedBy: string | null;
};

export type AdminRemovedModel = { id: string; displayName: string };

export type AdminModelCard = {
  id: string;
  displayName: string;
  adapter: ModelAdapter;
  languages: string[];
  glossary: boolean;
  health: ModelHealthState;
  healthLabel: string;
  calls: number;
  p50Ms: number | null;
  p95Ms: number | null;
  slotsBusy: number;
  slots: number;
  timeoutMs: number;
  endpoint: string;
  licence: string | null;
};

export type AdminLanguage = {
  code: string;
  name: string;
  englishName: string;
};

export type AdminPairRow = {
  a: string;
  b: string;
  modelId: string;
  modelConfigured: boolean;
  modelSupportsPair: boolean;
  modelUp: boolean;
  sameAsDefault: boolean;
  effectiveModelId: string | null;
  effectiveKind: RouteKind;
  changedLabel: string;
  // Null when the row was seeded or the person is no longer found: show only the label.
  changedBy: string | null;
};

export type AdminRouteCell = {
  a: string;
  b: string;
  modelId: string | null;
  kind: RouteKind;
  reason: RouteReason;
};

// PUT /api/admin/translations/default
export type AdminDefaultModelRequest = { modelId: string };

// POST /api/admin/translations/pairs
export type AdminPairCreateRequest = { a: string; b: string; modelId: string };

// PUT /api/admin/translations/pairs/{a}/{b}
export type AdminPairChangeRequest = { modelId: string };

// POST /api/admin/translations/try. No modelId: as live. "Both side by side" is two requests at once.
export type TranslationTryRequest = { text: string; from: string; to: string; modelId?: string };

export type TranslationTryResult = {
  outcome: TranslationOutcome;
  text: string | null;
  modelId: string | null;
  via: RouteKind;
  // Includes the slot wait, which is also reported on its own.
  ms: number;
  tokensIn: number;
  tokensOut: number;
  glossarySent: boolean;
  slotWaitMs: number;
};

// What the page hands every tab part (K10). No part calls useAdminTranslations itself.
export type AdminTranslationsPartProps = {
  view: AdminTranslationsView;
  // Replaces the view on 200 and resolves null. On a refusal it resolves the ApiError.message;
  // when the call never got an answer, "Can't reach SlideWorks".
  apply: (call: Promise<AdminTranslationsView>) => Promise<string | null>;
  toast: (message: string) => void;
};

// POST /api/admin/translations/models: add an OpenRouter model. Every member is required on the wire; the first five may be
// null and the server refuses them with a message.
export type AdminOpenRouterModelRequest = {
  remoteModel: string | null;
  displayName: string | null;
  languages: string[] | null;
  timeoutMs: number | null;
  parallel: number | null;
  denyDataCollection: boolean;
  reasoningOff: boolean;
};
