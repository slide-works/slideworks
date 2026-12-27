using System.Collections.Concurrent;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Features.Quiz;

namespace SlideWorks.WebApi.Tests.Support;

// IQuizBoards with the standings a test set for a run, empty for any other. Reads counts the calls for each run.
public sealed class FakeQuizBoards : IQuizBoards
{
    private readonly ConcurrentDictionary<Guid, IReadOnlyList<QuizStanding>> _standings = new();
    private readonly ConcurrentQueue<Guid> _reads = new();

    public static void AddTo(IServiceCollection services)
        => services.AddSingleton<FakeQuizBoards>().AddSingleton<IQuizBoards>(provider => provider.GetRequiredService<FakeQuizBoards>());

    public void Set(Guid runId, IReadOnlyList<QuizStanding> standings) => _standings[runId] = standings;

    public int Reads(Guid runId) => _reads.Count(read => read == runId);

    public Task<IReadOnlyList<QuizStanding>> OfAsync(Guid runId)
    {
        _reads.Enqueue(runId);
        return Task.FromResult(_standings.GetValueOrDefault(runId) ?? []);
    }
}
