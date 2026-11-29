import { describe, expect, it } from 'vitest';
import type {
  DeckCorrection,
  DeckCorrectionsError,
  DeckCorrectionsView,
  PutDeckCorrectionsRequest,
} from '../../api/types';
import {
  deckCorrectionsDuplicateHeard,
  deckCorrectionsView,
  putDeckCorrectionsRequest,
} from './deckCorrections';

const keys = <T>(table: Record<keyof T, true>) => Object.keys(table).sort();
const sorted = (value: object) => Object.keys(value).sort();

const VIEW = keys<DeckCorrectionsView>({ corrections: true, suggestions: true, max: true });
const PAIR = keys<DeckCorrection>({ heard: true, meant: true });
const REQUEST = keys<PutDeckCorrectionsRequest>({ corrections: true });
const ERROR = keys<DeckCorrectionsError>({ error: true, message: true });

describe('deck-corrections.json', () => {
  it('matches DeckCorrectionsView', () => {
    const view = deckCorrectionsView();
    expect(sorted(view)).toEqual(VIEW);
    expect(view.corrections).toHaveLength(2);
    expect(view.suggestions).toHaveLength(3);
    expect(view.max).toBe(100);
    for (const pair of view.corrections) expect(sorted(pair)).toEqual(PAIR);
  });

  it('matches PutDeckCorrectionsRequest', () => {
    const request = putDeckCorrectionsRequest();
    expect(sorted(request)).toEqual(REQUEST);
    for (const pair of request.corrections) expect(sorted(pair)).toEqual(PAIR);
  });

  it('holds the duplicate_heard error body', () => {
    const body = deckCorrectionsDuplicateHeard();
    expect(sorted(body)).toEqual(ERROR);
    expect(body.error).toBe('duplicate_heard');
  });

  it('hands out copies a test may change', () => {
    deckCorrectionsView().corrections[0].heard = 'changed';
    expect(deckCorrectionsView().corrections[0].heard).toBe('cube control');
  });
});
