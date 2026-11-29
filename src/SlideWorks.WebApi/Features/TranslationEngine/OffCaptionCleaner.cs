using Agoda.IoC.Core;
using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine;

// Cleanup is off: every line passes through unchanged.
// TODO: the real cleaner replaces this; it is Enabled only when Captions:Cleanup:Endpoint is set.
[RegisterSingleton(For = typeof(ICaptionCleaner))]
public sealed class OffCaptionCleaner : ICaptionCleaner
{
    public bool Enabled => false;

    public Task<CleanupResult> CleanAsync(CleanupRequest request, CancellationToken cancellationToken)
        => Task.FromResult(new CleanupResult(CleanupOutcome.Off, request.Text, null, 0));
}
