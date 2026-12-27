using System.Collections.Concurrent;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Quiz;

namespace SlideWorks.WebApi.Tests.Support;

// IQuizChanges that records the slides marked for each deck, in order, and publishes nothing.
public sealed class FakeQuizChanges : IQuizChanges
{
    private readonly ConcurrentQueue<(string Deck, int Slide)> _marked = new();

    public static void AddTo(IServiceCollection services)
        => services.AddSingleton<FakeQuizChanges>().AddSingleton<IQuizChanges>(provider => provider.GetRequiredService<FakeQuizChanges>());

    public IReadOnlyList<int> MarkedFor(string deckId) => [.. _marked.Where(m => m.Deck == deckId).Select(m => m.Slide)];

    public void Changed(string deckId, int slide) => _marked.Enqueue((deckId, slide));
}
