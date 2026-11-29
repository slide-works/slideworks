using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// TODO: replaced by the real commands that check each change, write the settings and override rows in one transaction
// and answer the refreshed view; until then every write changes nothing and answers the admin-translations.json sample.
[RegisterPerRequest(For = typeof(IAdminTranslationCommands))]
public class AdminTranslationCommandsStub(IAdminTranslationViews views) : IAdminTranslationCommands
{
    public Task<AdminTranslationsView> SetDefaultAsync(SetDefaultModelRequest request, CancellationToken cancellationToken)
        => views.BuildAsync(cancellationToken);

    public Task<AdminTranslationsView> AddPairAsync(AddPairRequest request, CancellationToken cancellationToken)
        => views.BuildAsync(cancellationToken);

    public Task<AdminTranslationsView> SetPairModelAsync(string a, string b, SetPairModelRequest request, CancellationToken cancellationToken)
        => views.BuildAsync(cancellationToken);

    public Task<AdminTranslationsView> RemovePairAsync(string a, string b, CancellationToken cancellationToken)
        => views.BuildAsync(cancellationToken);
}
