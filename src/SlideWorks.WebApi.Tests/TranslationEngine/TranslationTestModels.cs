namespace SlideWorks.WebApi.Tests.TranslationEngine;

// The two test models as Translation config (SW-943 K1), the same as AcceptanceApp's: hy-mt2-1.8b (the default) on
// llm-hymt2.test and translategemma-4b on llm-translategemma.test, each with en, th and ja.
public static class TranslationTestModels
{
    public const string HY = "hy-mt2-1.8b";
    public const string GEMMA = "translategemma-4b";
    public const string HY_HOST = "llm-hymt2.test";
    public const string GEMMA_HOST = "llm-translategemma.test";

    public static IReadOnlyDictionary<string, string?> Config() => new Dictionary<string, string?>
    {
        ["Translation:DefaultModel"] = HY,
        ["Translation:Models:0:Id"] = HY,
        ["Translation:Models:0:DisplayName"] = "Hy-MT2 1.8B",
        ["Translation:Models:0:Endpoint"] = $"http://{HY_HOST}",
        ["Translation:Models:0:Adapter"] = "HyMt2",
        ["Translation:Models:0:Languages:0"] = "en",
        ["Translation:Models:0:Languages:1"] = "th",
        ["Translation:Models:0:Languages:2"] = "ja",
        ["Translation:Models:0:TimeoutMs"] = "4000",
        ["Translation:Models:0:Parallel"] = "2",
        ["Translation:Models:1:Id"] = GEMMA,
        ["Translation:Models:1:DisplayName"] = "TranslateGemma 4B",
        ["Translation:Models:1:Endpoint"] = $"http://{GEMMA_HOST}",
        ["Translation:Models:1:Adapter"] = "TranslateGemma",
        ["Translation:Models:1:Languages:0"] = "en",
        ["Translation:Models:1:Languages:1"] = "th",
        ["Translation:Models:1:Languages:2"] = "ja",
        ["Translation:Models:1:TimeoutMs"] = "6000",
        ["Translation:Models:1:Parallel"] = "1",
    };
}
