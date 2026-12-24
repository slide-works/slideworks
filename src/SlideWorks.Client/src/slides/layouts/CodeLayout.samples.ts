import type { CodeSlots } from '../slots/code';

// Spec-only samples, with made-up names. Kept apart from the fixture components: a component test file can't
// import a component and plain data from one module.

export const harbour: CodeSlots = {
  kicker: 'Rates service',
  headline: 'Read the cache before the supplier',
  code: {
    language: 'csharp',
    file: 'RateService.cs',
    text: [
      'public async Task<Rate> GetRateAsync(int hotelId, Stay stay)',
      '{',
      '    var key = Key(hotelId, stay);',
      '    if (_cache.TryGetValue(key, out Rate? cached)) return cached;',
      '',
      '    var quote = await _supplier.QuoteAsync(hotelId, stay);',
      '    _cache.Set(key, quote, TimeSpan.FromMinutes(5));',
      '    return quote;',
      '}',
    ].join('\n'),
  },
};

export const focused: CodeSlots = {
  ...harbour,
  focus: [
    { from: 3, to: 4 },
    { from: 6, to: 7 },
  ],
  reveal: 'one-by-one',
};

export const beforeAfter: CodeSlots = {
  kicker: 'Rates service',
  headline: 'One lookup replaces a call per page view',
  code: {
    language: 'csharp',
    label: 'Before',
    text: [
      'public Task<Rate> GetRate(int id)',
      '{',
      '    // Every page view asks',
      '    return supplier.Quote(id);',
      '}',
    ].join('\n'),
    removed: [3, 4],
  },
  after: {
    language: 'csharp',
    label: 'After',
    text: [
      'public Task<Rate> GetRate(int id)',
      '{',
      '    return cache.GetOrAdd(id,',
      '        () => supplier.Quote(id));',
      '}',
    ].join('\n'),
    added: [3, 4],
  },
};

export const withCallout: CodeSlots = {
  ...harbour,
  callout: { tone: 'info', text: 'The supplier is only asked on a cache miss.' },
};
