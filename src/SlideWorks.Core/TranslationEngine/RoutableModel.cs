namespace SlideWorks.Core.TranslationEngine;

// What routing needs to know about a configured model (SW-943 K4): its id and the catalogue codes it translates.
public sealed record RoutableModel(string Id, IReadOnlyList<string> Languages);
