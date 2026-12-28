using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Polls;

namespace SlideWorks.WebApi.Tests.Support;

// IQuickGonePublisher for tests of what calls it: it publishes nothing and records each call, in order. Add it with
// FakeQuickGonePublisher.AddTo. Shared by every test in a fixture: each test uses deck ids of its own and reads GoneFor.
public sealed class FakeQuickGonePublisher : IQuickGonePublisher
{
    private readonly Lock _gate = new();
    private readonly List<(string DeckId, int Slide, Guid QuickId)> _gone = [];

    // The slide and quick poll of each call for this deck, in order.
    public IReadOnlyList<(int Slide, Guid QuickId)> GoneFor(string deckId)
    {
        lock (_gate)
        {
            return [.. _gone.Where(g => g.DeckId == deckId).Select(g => (g.Slide, g.QuickId))];
        }
    }

    public static void AddTo(IServiceCollection services)
        => services.AddSingleton<FakeQuickGonePublisher>().AddSingleton<IQuickGonePublisher>(provider => provider.GetRequiredService<FakeQuickGonePublisher>());

    public Task PublishGoneAsync(string deckId, int slide, Guid quickId)
    {
        lock (_gate)
        {
            _gone.Add((deckId, slide, quickId));
        }
        return Task.CompletedTask;
    }
}
