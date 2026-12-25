using SlideWorks.WebApi.Infrastructure.Rendering.Queue;
using SlideWorks.WebApi.Tests.Support;
using SlideWorks.WebApi.Tests.Support.Storage;
using Previews = SlideWorks.WebApi.Features.Previews.ServerPreviews;

namespace SlideWorks.WebApi.Tests;

// An ApiTestFixture whose host has server previews on, which needs Postgres. The queue is FakeDrawJobs, on the fixture's
// Clock, unless the fixture asks for the real one. A fixture that adds settings or services keeps base's.
[NeedsPostgres]
public abstract class PreviewsOnFixture : ApiTestFixture
{
    protected virtual bool RealQueue => false;

    protected override Dictionary<string, string?> ExtraConfig => new() { [Previews.SETTING] = "true" };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        if (RealQueue)
        {
            return;
        }
        services.AddSingleton(provider => new FakeDrawJobs(provider.GetRequiredService<TimeProvider>(), provider.GetRequiredService<DrawTimes>()));
        services.AddSingleton<IDrawJobs>(provider => provider.GetRequiredService<FakeDrawJobs>());
    };
}
