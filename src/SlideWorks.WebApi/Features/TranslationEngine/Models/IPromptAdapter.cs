using SlideWorks.Core.TranslationEngine;

namespace SlideWorks.WebApi.Features.TranslationEngine.Models;

// Builds one model family's chat request from a translation request (SW-943 K3 step 4). Adapters are registered by
// Agoda.IoC and picked by TranslationModelOptions.Adapter.
public interface IPromptAdapter
{
    ModelAdapter Adapter { get; }

    // From and To are catalogue codes; the adapter maps them to what its model needs.
    BuiltChat Build(TranslationRequest request);
}
