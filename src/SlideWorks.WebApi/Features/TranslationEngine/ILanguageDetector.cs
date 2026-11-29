namespace SlideWorks.WebApi.Features.TranslationEngine;

// Which catalogue language a text is in (SW-943 K2b, D21): synchronous and in-process, never a model call. It returns a
// LanguageCatalogue code, and hint when it is unsure or its answer isn't in the catalogue. It never throws and never
// logs the text (D18). ITranslator calls it for a request with DetectFrom, and SW-944 calls it directly.
public interface ILanguageDetector
{
    string Detect(string text, string hint);
}
