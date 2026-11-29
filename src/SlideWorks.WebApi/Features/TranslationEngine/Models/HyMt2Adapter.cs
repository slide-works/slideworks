using System.Text;
using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine.Models;

// Hy-MT2's prompt, from the Hunyuan-MT model card's English templates: the default translation prompt, with its
// Terminology block (the glossary) and its background block (the slide's lines and the last sentences) put above it
// when there are any. The card ends the instruction "into {lang}. Note that ..."; the instruction here reads
// "into {lang}, and ..." so the line that names the target stays readable to FakeLlamaServer (K7). A one-line rule to
// keep code and product names as written sits above that line and never says "into ". The source text is the last line.
[RegisterSingleton(For = typeof(IPromptAdapter))]
public sealed class HyMt2Adapter : IPromptAdapter
{
    public ModelAdapter Adapter => ModelAdapter.HyMt2;

    public BuiltChat Build(TranslationRequest request)
    {
        var language = ModelLanguageCodes.HyMt2Name(request.To);
        var prompt = new StringBuilder();
        var background = request.Context.SlideLines.Concat(request.Context.RecentLines).Where(line => !string.IsNullOrWhiteSpace(line)).ToList();
        if (background.Count > 0)
        {
            prompt.Append("[Background Information]\n").Append(string.Join('\n', background)).Append("\n\n");
        }
        var terms = request.Context.Glossary;
        if (terms.Count > 0)
        {
            prompt.Append("Reference the following translations:\n");
            foreach (var term in terms)
            {
                prompt.Append(term.Source).Append(" translates to ").Append(term.Target).Append('\n');
            }
            prompt.Append('\n');
        }
        prompt.Append("Keep code identifiers, commands, file names and product names exactly as written.\n");
        prompt.Append("Translate the following text into ").Append(language)
            .Append(", and you must ONLY output the translated result without any additional explanation:\n\n")
            .Append(request.Text);
        var body = new ChatCompletionRequest([new ChatMessage("user", prompt.ToString())], 0, MaxTokens.For(request.Text));
        return new BuiltChat(body, terms.Count > 0);
    }
}
