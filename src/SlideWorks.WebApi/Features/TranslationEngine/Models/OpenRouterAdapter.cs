using System.Text;
using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.Core.Translations;

namespace SlideWorks.WebApi.Features.TranslationEngine.Models;

// The prompt for general chat models behind OpenRouter (SW-1261 C6). What stays the same for a slide (the rules, the
// glossary, the slide's lines) is the system message, so a provider's prompt cache can reuse it; the recent sentences and
// the text change on every caption and come last, in the user message. The last two lines keep the shape the fakes read:
// the instruction that names the target, a blank line, then the text. The caller adds the model name and switches.
[RegisterSingleton(For = typeof(IPromptAdapter))]
public sealed class OpenRouterAdapter : IPromptAdapter
{
    public ModelAdapter Adapter => ModelAdapter.OpenRouter;

    public BuiltChat Build(TranslationRequest request)
    {
        var from = NameOf(request.From);
        var to = NameOf(request.To);
        var system = new StringBuilder();
        system.Append("You translate live presentation captions from ").Append(from).Append(" into ").Append(to).Append(".\n")
            .Append("Reply with the translation only: no notes, quotes or explanations.\n")
            .Append("Keep code identifiers, commands, file names and product names exactly as written.");
        var terms = request.Context.Glossary;
        if (terms.Count > 0)
        {
            system.Append("\nUse these translations for terms:");
            foreach (var term in terms)
            {
                system.Append('\n').Append(term.Source).Append(" → ").Append(term.Target);
            }
        }
        var slide = Lines(request.Context.SlideLines);
        if (slide.Count > 0)
        {
            system.Append("\nThis slide says:\n").Append(string.Join('\n', slide));
        }
        var user = new StringBuilder();
        var recent = Lines(request.Context.RecentLines);
        if (recent.Count > 0)
        {
            user.Append("Recent sentences:\n").Append(string.Join('\n', recent)).Append("\n\n");
        }
        user.Append("Translate the following text into ").Append(to)
            .Append(", and you must ONLY output the translated result:\n\n").Append(request.Text);
        var body = new ChatCompletionRequest(
            [new ChatMessage("system", system.ToString()), new ChatMessage("user", user.ToString())],
            0,
            MaxTokens.For(request.Text));
        return new BuiltChat(body, terms.Count > 0);
    }

    private static string NameOf(string code) => LanguageCatalogue.Find(code)?.EnglishName ?? code;

    private static List<string> Lines(IReadOnlyList<string> lines) => [.. lines.Where(line => !string.IsNullOrWhiteSpace(line))];
}
