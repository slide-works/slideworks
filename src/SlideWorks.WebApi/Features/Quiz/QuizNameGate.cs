using Agoda.IoC.Core;
using SlideWorks.WebApi.Infrastructure.Setup;

namespace SlideWorks.WebApi.Features.Quiz;

// The turn a name's write takes. SQLite has one write lock, and a writer waiting for it polls while it holds a pool thread,
// so a room's worth of names would leave the answer writer and the round deadlines waiting behind them for seconds. The
// turns here are waited for without a thread. Postgres needs none. Per process.
public interface IQuizNameGate
{
    // Waits for a turn; dispose it to give it back.
    Task<IDisposable> EnterAsync();
}

[RegisterSingleton(For = typeof(IQuizNameGate))]
public sealed class QuizNameGate(IConfiguration configuration) : IQuizNameGate, IDisposable
{
    public const int AT_ONCE = 1;

    private readonly SemaphoreSlim _turns = new(AT_ONCE, AT_ONCE);
    private readonly bool _needed = !StorageSettings.UsesPostgres(configuration);

    public async Task<IDisposable> EnterAsync()
    {
        if (_needed)
        {
            await _turns.WaitAsync();
        }
        return new Turn(_needed ? _turns : null);
    }

    public void Dispose() => _turns.Dispose();

    private sealed class Turn(SemaphoreSlim? turns) : IDisposable
    {
        public void Dispose() => turns?.Release();
    }
}
