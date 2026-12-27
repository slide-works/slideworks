using System.Collections.Concurrent;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Quiz;

namespace SlideWorks.WebApi.Tests.Support;

// IQuizResume for tests of what moves the presenter: a slide with a step set resumes there, any other gives null, and Fail
// makes that slide's read throw. Each read is recorded. Shared by a fixture, so each test uses deck ids of its own.
public sealed class FakeQuizResume : IQuizResume
{
    private readonly ConcurrentDictionary<(string Deck, int Slide), int?> _steps = new();
    private readonly ConcurrentQueue<(string Deck, int Slide)> _reads = new();

    public static void AddTo(IServiceCollection services)
        => services.AddSingleton<FakeQuizResume>().AddSingleton<IQuizResume>(provider => provider.GetRequiredService<FakeQuizResume>());

    public void Set(string deckId, int slide, int step) => _steps[(deckId, slide)] = step;

    public void Fail(string deckId, int slide) => _steps[(deckId, slide)] = null;

    public IReadOnlyList<int> ReadsFor(string deckId) => [.. _reads.Where(r => r.Deck == deckId).Select(r => r.Slide)];

    public Task<int?> StepAsync(string deckId, int slide)
    {
        _reads.Enqueue((deckId, slide));
        if (!_steps.TryGetValue((deckId, slide), out var step))
        {
            return Task.FromResult<int?>(null);
        }
        return step is null ? throw new InvalidOperationException("The read failed.") : Task.FromResult(step);
    }
}
