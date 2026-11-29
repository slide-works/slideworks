namespace SlideWorks.WebApi.Features.TranslationEngine;

// One glossary entry (SW-943 K2): translate Source as Target.
public sealed record GlossaryTerm(string Source, string Target);
