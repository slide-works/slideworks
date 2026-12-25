using Agoda.IoC.Core;
using SlideWorks.WebApi.Features.Previews.Store;

namespace SlideWorks.WebApi.Features.Previews;

// Which IPreviews the app gets, by SLIDEWORKS_SERVER_PREVIEWS.
public sealed class PreviewsRegistration : IComponentFactory<IPreviews>
{
    public IPreviews Build(IComponentResolver c) => c.Resolve<ServerPreviews>().On ? c.Resolve<PreviewStore>() : new NoPreviews();
}
