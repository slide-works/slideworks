import { api } from '../client';

// GET /api/speech/models (L4; sample screens/speech-models.json): the active models only.
export type SpeechModelPurpose = 'stt' | 'vad';

export type SpeechModelFile = {
  role: string;
  name: string;
  url: string;
  bytes: number;
  sha256: string;
};

export type SpeechModelView = {
  id: string;
  purpose: SpeechModelPurpose;
  engine: string;
  modelType: string;
  languages: string[];
  files: SpeechModelFile[];
  bytes: number;
  licence: string | null;
};

export type SpeechModelsView = { models: SpeechModelView[] };

export function getSpeechModels(): Promise<SpeechModelsView> {
  return api.get<SpeechModelsView>('/api/speech/models');
}
