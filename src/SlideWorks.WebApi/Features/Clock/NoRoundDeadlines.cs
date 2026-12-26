using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Features.Clock;

// TODO: the hosted service that waits for deadlines and closes rounds replaces this class. Until then nothing closes
// by itself.
[RegisterSingleton(For = typeof(IRoundDeadlines))]
public sealed class NoRoundDeadlines : IRoundDeadlines
{
    public void Changed()
    {
        // Nothing waits for a deadline yet.
    }
}
