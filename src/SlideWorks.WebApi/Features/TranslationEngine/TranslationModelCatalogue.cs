using System.Globalization;
using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;
using SlideWorks.Core.Translations;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// The configured translation models (SW-943 K1), read from the Translation section when first resolved, after every
// configuration source (test overrides included); the environment form is Translation__DefaultModel and
// Translation__Models__0__Id (D16). Program.cs resolves it at startup, so an invalid entry stops the server with a
// message naming its key (D19): an empty or duplicate Id, an Endpoint that isn't an absolute http(s) URL, an unknown or
// missing Adapter, a Languages code not in LanguageCatalogue, or a TimeoutMs or Parallel below 1. An empty list is
// valid. Adapter=OpenRouter is refused: config models are llama-server models, and OpenRouter models live in the database
// (TranslationModels). A missing DisplayName shows the Id. DefaultModel isn't checked against Models: it only seeds the admin's
// default, and a model a deploy removed is flagged on the admin page instead (D12).
[RegisterSingleton]
public sealed class TranslationModelCatalogue
{
    private readonly TranslationOptions _options;

    public TranslationModelCatalogue(IConfiguration configuration)
    {
        var section = configuration.GetSection(TranslationOptions.SECTION);
        var models = section.GetSection(nameof(TranslationOptions.Models)).GetChildren()
            .OrderBy(entry => int.TryParse(entry.Key, NumberStyles.None, CultureInfo.InvariantCulture, out var index) ? index : int.MaxValue)
            .Select(Read)
            .ToList();
        var duplicate = models.GroupBy(model => model.Id, StringComparer.Ordinal).FirstOrDefault(group => group.Count() > 1);
        if (duplicate != null)
        {
            throw new InvalidOperationException(
                $"{TranslationOptions.SECTION}:{nameof(TranslationOptions.Models)} lists the Id \"{duplicate.Key}\" more than once. Each model needs its own Id.");
        }
        _options = new TranslationOptions(Text(section[nameof(TranslationOptions.DefaultModel)]), models.AsReadOnly());
    }

    public IReadOnlyList<TranslationModelOptions> Models => _options.Models;

    // The configured Translation:DefaultModel, or null when it isn't set.
    public string? DefaultModel => _options.DefaultModel;

    // The model with this id, compared ordinally, or null when none is configured.
    public TranslationModelOptions? Find(string id) =>
        Models.FirstOrDefault(model => string.Equals(model.Id, id, StringComparison.Ordinal));

    private static TranslationModelOptions Read(IConfigurationSection entry)
    {
        var id = Text(entry[nameof(TranslationModelOptions.Id)])
            ?? throw Invalid(entry, nameof(TranslationModelOptions.Id), "is empty. Each model needs an Id");
        var endpoint = Text(entry[nameof(TranslationModelOptions.Endpoint)]);
        if (!Uri.TryCreate(endpoint, UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            throw Invalid(entry, nameof(TranslationModelOptions.Endpoint), $"is \"{endpoint}\", which isn't an absolute http or https URL");
        }
        var adapterText = Text(entry[nameof(TranslationModelOptions.Adapter)]);
        if (!Enum.TryParse<ModelAdapter>(adapterText, ignoreCase: true, out var adapter) || !Enum.IsDefined(adapter) || adapter == ModelAdapter.OpenRouter || int.TryParse(adapterText, NumberStyles.Integer, CultureInfo.InvariantCulture, out _))
        {
            throw Invalid(entry, nameof(TranslationModelOptions.Adapter), $"is \"{adapterText}\", which isn't one of {string.Join(", ", Enum.GetNames<ModelAdapter>().Where(name => name != nameof(ModelAdapter.OpenRouter)))}");
        }
        var languages = entry.GetSection(nameof(TranslationModelOptions.Languages)).GetChildren().ToList();
        var unknown = languages.FirstOrDefault(language => LanguageCatalogue.Find(language.Value ?? "") == null);
        if (unknown != null)
        {
            throw new InvalidOperationException(
                $"{unknown.Path} is \"{unknown.Value}\", which is not a language in the catalogue (src/contracts/languages.json).");
        }
        return new TranslationModelOptions(
            id,
            Text(entry[nameof(TranslationModelOptions.DisplayName)]) ?? id,
            endpoint,
            adapter,
            [.. languages.Select(language => language.Value!)],
            AtLeastOne(entry, nameof(TranslationModelOptions.TimeoutMs)),
            AtLeastOne(entry, nameof(TranslationModelOptions.Parallel)),
            Text(entry[nameof(TranslationModelOptions.Licence)]));
    }

    private static int AtLeastOne(IConfigurationSection entry, string key)
    {
        var text = entry[key];
        return int.TryParse(text, NumberStyles.Integer, CultureInfo.InvariantCulture, out var value) && value >= 1
            ? value
            : throw Invalid(entry, key, $"is \"{text}\", which isn't a whole number of at least 1");
    }

    private static InvalidOperationException Invalid(IConfigurationSection entry, string key, string problem) =>
        new($"{entry.Path}:{key} {problem}.");

    private static string? Text(string? value) => value?.Trim() is { Length: > 0 } text ? text : null;
}
