using SlideWorks.WebApi.Features.TranslationEngine;

namespace SlideWorks.WebApi.Tests.Support;

// ICaptionDebug that answers On (off by default).
public sealed class FakeCaptionDebug : ICaptionDebug
{
    public bool On { get; set; }

    public Task<bool> IsOnAsync(CancellationToken cancellationToken) => Task.FromResult(On);
}
