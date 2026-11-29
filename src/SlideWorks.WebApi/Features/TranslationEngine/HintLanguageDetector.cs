using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// The stand-in ILanguageDetector: it always answers the hint, which K2b allows when a detector is unsure.
// TODO: replace with an in-process language identifier (a library, not a model call) that picks from LanguageCatalogue.
[RegisterSingleton(For = typeof(ILanguageDetector))]
public sealed class HintLanguageDetector : ILanguageDetector
{
    public string Detect(string text, string hint) => hint;
}
