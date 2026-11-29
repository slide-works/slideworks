using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine.Models;

// TranslateGemma's chat template takes the text with source and target language codes and nothing else, so the
// glossary and context are left out (D5).
[RegisterSingleton(For = typeof(IPromptAdapter))]
public sealed class TranslateGemmaAdapter : IPromptAdapter
{
    public ModelAdapter Adapter => ModelAdapter.TranslateGemma;

    public BuiltChat Build(TranslationRequest request)
    {
        var part = new GemmaTextPart("text", ModelLanguageCodes.GemmaCode(request.From), ModelLanguageCodes.GemmaCode(request.To), request.Text);
        var body = new ChatCompletionRequest([new ChatMessage("user", new[] { part })], 0, MaxTokens.For(request.Text));
        return new BuiltChat(body, false);
    }
}
