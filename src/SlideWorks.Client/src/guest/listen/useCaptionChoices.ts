import {
  readChoices,
  writeChoice,
  type ListenChoices,
} from '@slideworks/core/liveSpeech/listenChoices';
import { platform } from '@slideworks/core/platform';
import { useCallback, useSyncExternalStore } from 'react';

// The landscape captions' remembered choices (C5): size, place and shown. The menu writes them, and the captions and the
// slide mirror read them, so one change reaches all three in the same render. The store is the phone's persistent store.
export type CaptionChoices = Pick<ListenChoices, 'captionSize' | 'captionPlace' | 'captionsShown'>;

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// A string snapshot, so React compares by value while readChoices builds a new object on every call.
function snapshot(): string {
  const { captionSize, captionPlace, captionsShown } = readChoices(platform().persistentStore());
  return `${captionSize}|${captionPlace}|${captionsShown}`;
}

export function useCaptionChoices(): CaptionChoices & {
  choose<K extends keyof CaptionChoices>(key: K, value: CaptionChoices[K]): void;
} {
  const key = useSyncExternalStore(subscribe, snapshot, snapshot);
  const [captionSize, captionPlace, shown] = key.split('|');
  const choose = useCallback(
    <K extends keyof CaptionChoices>(name: K, value: CaptionChoices[K]) => {
      writeChoice(platform().persistentStore(), name, value as ListenChoices[K]);
      listeners.forEach((listener) => listener());
    },
    [],
  );
  return {
    captionSize: captionSize as CaptionChoices['captionSize'],
    captionPlace: captionPlace as CaptionChoices['captionPlace'],
    captionsShown: shown === 'true',
    choose,
  };
}
