import type { TalkSummary } from './types';

export function CsvButton(props: { deckId: string; talk: Pick<TalkSummary, 'id' | 'live'> }) {
  void props;
  // TODO: draws nothing until the download of a talk's CSV is written here.
  return null;
}
