// GET /api/decks/{id}/corrections (SW-1149 C3) as typed fixtures, built from src/contracts/screens/deck-corrections.json.
// Each call returns a fresh copy, so a test may change its own. deckCorrections.test.ts checks the exact key sets.
import deckCorrectionsJson from '@contracts/screens/deck-corrections.json' with { type: 'json' };
import type {
  DeckCorrectionsError,
  DeckCorrectionsView,
  PutDeckCorrectionsRequest,
} from '../../api/types';
import type { Widen } from './widen';

const VIEW = deckCorrectionsJson.view satisfies Widen<DeckCorrectionsView>;
const REQUEST = deckCorrectionsJson.request satisfies Widen<PutDeckCorrectionsRequest>;
const DUPLICATE_HEARD = deckCorrectionsJson.duplicateHeard satisfies Widen<DeckCorrectionsError>;

// Two corrections, three suggestions and the maximum of 100.
export function deckCorrectionsView(
  overrides: Partial<DeckCorrectionsView> = {},
): DeckCorrectionsView {
  return { ...(structuredClone(VIEW) as DeckCorrectionsView), ...overrides };
}

export function putDeckCorrectionsRequest(
  overrides: Partial<PutDeckCorrectionsRequest> = {},
): PutDeckCorrectionsRequest {
  return { ...(structuredClone(REQUEST) as PutDeckCorrectionsRequest), ...overrides };
}

// The 400 body of a PUT whose list repeats a heard text.
export function deckCorrectionsDuplicateHeard(): DeckCorrectionsError {
  return structuredClone(DUPLICATE_HEARD) as DeckCorrectionsError;
}
