import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import type { ModelStatus } from '../../speech/models/types';
import type { ListenLanguage } from './parts/props';

// The languages that can be listened for: each language of each stt model in the manifest, with that model's state.
export function listenLanguages(
  manifest: SpeechModelView[],
  statuses: ModelStatus[],
): ListenLanguage[] {
  return manifest
    .filter((model) => model.purpose === 'stt')
    .flatMap((model) =>
      model.languages.map((lang) => ({
        lang,
        modelId: model.id,
        state: statuses.find((s) => s.id === model.id)?.state ?? 'missing',
      })),
    );
}
