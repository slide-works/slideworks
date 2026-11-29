namespace SlideWorks.Core.TranslationEngine;

// A live admin override (SW-943 K5): the pair A ↔ B, with A < B by ordinal compare, goes to ModelId in both directions.
// ChangedAt and ChangedByUserId say when and by whom the row last changed; ChangedByUserId is null once that person is
// gone.
public sealed record PairOverride(string A, string B, string ModelId, DateTimeOffset ChangedAt, Guid? ChangedByUserId);
