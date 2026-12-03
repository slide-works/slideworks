import { describe, expect, test } from 'vitest';
import { modelOptionLabel } from './modelLabels';

describe('modelOptionLabel', () => {
  test('names OpenRouter after an OpenRouter model', () => {
    expect(modelOptionLabel({ displayName: 'Gemini 2.5 Flash Lite', adapter: 'openRouter' })).toBe(
      'Gemini 2.5 Flash Lite · OpenRouter',
    );
  });

  test.each(['hyMt2', 'translateGemma'] as const)('leaves a %s model as named', (adapter) => {
    expect(modelOptionLabel({ displayName: 'Hy-MT2 1.8B', adapter })).toBe('Hy-MT2 1.8B');
  });
});
