using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine.Models;

// TranslateGemma's chat template takes the text as the message and the source and target language codes as chat_template_kwargs, and nothing else, so the
// glossary and context are left out (D5).
[RegisterSingleton(For = typeof(IPromptAdapter))]
public sealed class TranslateGemmaAdapter : IPromptAdapter
{
    public ModelAdapter Adapter => ModelAdapter.TranslateGemma;

    public BuiltChat Build(TranslationRequest request)
    {
        var kwargs = new GemmaTemplateKwargs(ModelLanguageCodes.GemmaCode(request.From), ModelLanguageCodes.GemmaCode(request.To));
        var body = new ChatCompletionRequest([new ChatMessage("user", request.Text)], 0, MaxTokens.For(request.Text), kwargs);
        return new BuiltChat(body, false);
    }
}
