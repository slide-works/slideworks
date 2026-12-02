namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// Builds the admin translations view (K9) from the configured models, the admin's settings, live health and metrics.
public interface IAdminTranslationViews
{
    Task<AdminTranslationsView> BuildAsync(CancellationToken cancellationToken);
}
