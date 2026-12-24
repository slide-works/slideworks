using System.Text.Json;
using SlideWorks.WebApi.Features.Previews;

namespace SlideWorks.WebApi.Features.Images.Drafts.Adopt;

public static class DraftPicturesRegistration
{
    public static IServiceCollection AddDraftPictures(this IServiceCollection services) =>
        services.AddScoped<IDraftPictures>(provider =>
            provider.GetRequiredService<ServerPreviews>().On ? new NotBuilt() : new NoDraftPictures());

    // TODO: replaced by the drafts of the Postgres table.
    private sealed class NotBuilt : IDraftPictures
    {
        private const string NOT_BUILT = "Picture drafts are not built yet.";

        public IDeckImages Over(IDeckImages images) => throw new NotSupportedException(NOT_BUILT);

        public Task<IReadOnlyList<string>> AdoptAsync(string deckId, string layout, JsonElement slots, CancellationToken ct)
            => throw new NotSupportedException(NOT_BUILT);

        public Task DiscardAsync(string deckId, IReadOnlyList<string> ids) => throw new NotSupportedException(NOT_BUILT);
    }
}
