// The admin Speech to text API's wire shapes (SW-884 L5), mirrored by hand from the server's records. Enums are
// camelCase strings; every label is worded on the server. Sample: src/contracts/screens/admin-speech.json.

export type SpeechModelPurpose = 'stt' | 'vad';

// One file of a model, as in GET /api/speech/models (L4) and the add form.
export type SpeechModelFile = {
  role: 'encoder' | 'decoder' | 'joiner' | 'tokens' | 'vad';
  name: string;
  url: string;
  bytes: number;
  sha256: string;
};

// GET /api/admin/speech, and the answer to every write.
export type AdminSpeechView = {
  models: AdminSpeechModel[];
  latency: AdminSpeechLatencyRow[];
  // One row per cleanup model, empty until a line has been cleaned.
  cleanup: AdminCleanupRow[];
  // "Last 30 days".
  windowLabel: string;
};

export type AdminSpeechModel = {
  id: string;
  purpose: SpeechModelPurpose;
  // A vad model has none.
  languages: string[];
  bytes: number;
  active: boolean;
  licence: string | null;
  addedLabel: string;
};

// A row groups the last 30 days of deliveries by speech model and translation model; translateModelId null means the
// line was delivered as heard.
export type AdminSpeechLatencyRow = {
  sttModelId: string;
  translateModelId: string | null;
  lines: number;
  sttP50Ms: number | null;
  translateP50Ms: number | null;
  translateP95Ms: number | null;
  sendP50Ms: number | null;
  sendP95Ms: number | null;
  notTranslatedPercent: number;
};

// Lines of the last 30 days cleaned by one cleanup model, counted once per line. The percents are of those lines, rounded:
// Cleaned, dropped as noise (Empty), and fell back to the heard text (TimedOut plus Failed). p50Ms and p95Ms are null when
// there are no lines.
export type AdminCleanupRow = {
  modelId: string;
  lines: number;
  p50Ms: number | null;
  p95Ms: number | null;
  cleanedPercent: number;
  droppedPercent: number;
  fallbackPercent: number;
};

// POST /api/admin/speech/models.
export type AdminSpeechModelInput = {
  id: string;
  purpose: SpeechModelPurpose;
  engine: string;
  modelType: string;
  languages: string[];
  files: SpeechModelFile[];
  licence: string | null;
};
