using SlideWorks.Core.Translations;

namespace SlideWorks.WebApi.Features.TranslationEngine.Models;

// Catalogue codes as each model family spells them (SW-943 K3).
public static class ModelLanguageCodes
{
    // HyMt2 reads English language names.
    public static string HyMt2Name(string code) => code switch
    {
        "zh-Hans" => "Chinese",
        "zh-Hant" => "Traditional Chinese",
        "yue" => "Cantonese",
        _ => LanguageCatalogue.Find(code)?.EnglishName ?? code,
    };

    // TranslateGemma reads language codes.
    public static string GemmaCode(string code) => code switch
    {
        "zh-Hans" => "zh-CN",
        "zh-Hant" => "zh-TW",
        _ => code,
    };
}
