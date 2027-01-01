using SlideWorks.Core.OpenResponses;

namespace SlideWorks.WebApi.Features.OpenResponses;

// Takes a guest's change to a word cloud or short text, to publish it soon. A singleton.
public interface IOpenResponsePump
{
    // Call after the commit. It never throws and never waits for the publish.
    void Mark(string deckId, int slide, OpenResponseKind kind);
}
