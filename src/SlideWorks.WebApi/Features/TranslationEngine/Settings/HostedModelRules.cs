using System.Text.RegularExpressions;
using Agoda.IoC.Core;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Features.TranslationEngine.Admin;
using SlideWorks.WebApi.Features.TranslationEngine.OpenRouter;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.TranslationEngine.Settings;

// The refusals for adding and removing an OpenRouter model, in the order of SW-1261 C4. They write nothing and take no lock.
[RegisterPerRequest(For = typeof(IHostedModelRules))]
public sealed partial class HostedModelRules(
    OpenRouterSettings settings,
    OpenRouterModelCheck check,
    TranslationModelCatalogue catalogue) : IHostedModelRules
{
    private const int MAX_REMOTE_MODEL = 200;
    private const int MAX_NAME = 60;
    private const int MIN_TIMEOUT_MS = 100;
    private const int MAX_TIMEOUT_MS = 60000;
    private const int MIN_PARALLEL = 1;
    private const int MAX_PARALLEL = 32;

    [GeneratedRegex("^[a-z0-9][a-z0-9._-]*/[a-z0-9][a-z0-9._:-]*$", RegexOptions.CultureInvariant)]
    private static partial Regex RemoteModelPattern();

    public async Task<ValidHostedModel> CheckAddAsync(AddOpenRouterModelRequest request, CancellationToken cancellationToken)
    {
        if (!settings.KeySet)
        {
            throw new BadRequestException($"Set {OpenRouterSettings.ENV_NAME} on the server to add OpenRouter models.");
        }
        var remoteModel = (request.RemoteModel ?? "").Trim();
        if (remoteModel.Length == 0)
        {
            throw new BadRequestException("Type the OpenRouter model, such as google/gemini-2.5-flash-lite.");
        }
        if (remoteModel.Length > MAX_REMOTE_MODEL)
        {
            throw new BadRequestException($"That model name is too long. OpenRouter model names are at most {MAX_REMOTE_MODEL} characters.");
        }
        if (!RemoteModelPattern().IsMatch(remoteModel))
        {
            throw new BadRequestException("That isn't an OpenRouter model name. Copy it from the model's page, such as google/gemini-2.5-flash-lite.");
        }
        var displayName = (request.DisplayName ?? "").Trim();
        if (displayName.Length == 0)
        {
            throw new BadRequestException("Give the model a name for this page.");
        }
        if (displayName.Length > MAX_NAME)
        {
            throw new BadRequestException($"Keep the name to {MAX_NAME} characters or fewer.");
        }
        var languages = OrderedLanguages(request.Languages);
        if (languages.Count < 2)
        {
            throw new BadRequestException("Pick at least two languages for this model.");
        }
        if (request.TimeoutMs is not (>= MIN_TIMEOUT_MS and <= MAX_TIMEOUT_MS))
        {
            throw new BadRequestException($"Set the timeout to between {MIN_TIMEOUT_MS} and {MAX_TIMEOUT_MS} ms.");
        }
        if (request.Parallel is not (>= MIN_PARALLEL and <= MAX_PARALLEL))
        {
            throw new BadRequestException($"Set calls at once to between {MIN_PARALLEL} and {MAX_PARALLEL}.");
        }
        await EnsureListedAsync(remoteModel, cancellationToken);
        return new ValidHostedModel(remoteModel, displayName, languages, request.TimeoutMs.Value, request.Parallel.Value, request.DenyDataCollection, request.ReasoningOff);
    }

    public void CheckRemove(string id)
    {
        if (catalogue.Find(id) != null)
        {
            throw new BadRequestException("That model is in the server config. Remove it there.");
        }
    }

    // The distinct catalogue codes in catalogue order. Refuses the first code that isn't in the catalogue.
    private static List<string> OrderedLanguages(IReadOnlyList<string>? requested)
    {
        var codes = new HashSet<string>(StringComparer.Ordinal);
        foreach (var raw in requested ?? [])
        {
            var code = (raw ?? "").Trim();
            var language = LanguageCatalogue.Find(code) ?? throw new BadRequestException($"{code} isn't a supported language.");
            codes.Add(language.Code);
        }
        return LanguageCatalogue.All.Select(language => language.Code).Where(codes.Contains).ToList();
    }

    private async Task EnsureListedAsync(string remoteModel, CancellationToken cancellationToken)
    {
        bool listed;
        try
        {
            listed = await check.ExistsAsync(remoteModel, cancellationToken);
        }
        catch (OpenRouterUnavailableException)
        {
            throw new BadRequestException("Couldn't reach OpenRouter to check the model. Try again in a minute.");
        }
        if (!listed)
        {
            throw new BadRequestException($"OpenRouter has no model called {remoteModel}.");
        }
    }
}
