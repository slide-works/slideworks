using SlideWorks.WebApi.Features.Previews;

namespace SlideWorks.WebApi.Features.Images.Drafts.Adopt;

public static class DraftPicturesRegistration
{
    public static IServiceCollection AddDraftPictures(this IServiceCollection services) =>
        services.AddScoped<IDraftPictures>(provider =>
            provider.GetRequiredService<ServerPreviews>().On
                ? ActivatorUtilities.CreateInstance<DraftPictures>(provider)
                : new NoDraftPictures());
}
