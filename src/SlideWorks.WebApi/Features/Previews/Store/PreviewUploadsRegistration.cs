using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.Previews.Store;

// Which IPreviewUploads the app gets, by SLIDEWORKS_SERVER_PREVIEWS.
public sealed class PreviewUploadsRegistration : IComponentFactory<IPreviewUploads>
{
    public IPreviewUploads Build(IComponentResolver c) => c.Resolve<ServerPreviews>().On ? c.Resolve<PreviewUploads>() : new NoPreviewUploads();
}
