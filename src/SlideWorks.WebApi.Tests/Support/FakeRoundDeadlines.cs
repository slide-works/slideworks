using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Clock;

namespace SlideWorks.WebApi.Tests.Support;

// IRoundDeadlines for a test of a service that opens, extends or closes rounds: it counts the calls. Add it with AddTo.
// The app, and so this fake, is shared by every test in a fixture, so compare the count before and after the act.
public sealed class FakeRoundDeadlines : IRoundDeadlines
{
    private int _changes;

    public static void AddTo(IServiceCollection services)
        => services.AddSingleton<FakeRoundDeadlines>().AddSingleton<IRoundDeadlines>(provider => provider.GetRequiredService<FakeRoundDeadlines>());

    public int Changes => Volatile.Read(ref _changes);

    public void Changed() => Interlocked.Increment(ref _changes);
}
