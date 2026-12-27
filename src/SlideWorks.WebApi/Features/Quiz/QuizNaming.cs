using System.Security.Cryptography;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Infrastructure.Database;

namespace SlideWorks.WebApi.Features.Quiz;

// Assigned names (C8), from one queue per server. A room's unnamed guests read and answer within the same seconds, and a
// transaction each would compete with the answer writer until answers that arrived in time were refused; here one batch is
// written at a time. Two requests for one guest in one session share one result, and the first one's question stands.
public interface IQuizNaming
{
    // The guest's player row, untracked: the one they have, or a new one with a suggested name. It waits for the batch.
    Task<QuizPlayer> NameAsync(Guid sessionId, string guestId, int? question);

    // The same without waiting, for a caller that has nothing to say about the name, such as an answer already stored.
    // Returns at once and never throws. A failure is logged with the session's id.
    void Ask(Guid sessionId, string guestId, int? question);
}

// The queue is in memory. A host that stops waits for it, no longer than it allows; a process that dies loses what is
// queued, and the guest's next read asks again.
[RegisterSingleton(Concrete = true)]
[RegisterSingleton(For = typeof(IQuizNaming), Factory = typeof(Seam))]
[RegisterSingleton(For = typeof(IHostedService), Factory = typeof(HostedSeam))]
public sealed class QuizNaming(IServiceScopeFactory scopes, TimeProvider clock, ILogger<QuizNaming> logger) : IQuizNaming, IHostedService
{
    public const int BATCH = 100;

    // Each further try means another writer got one of the batch's names or guests first.
    private const int ATTEMPTS = 20;

    private readonly Lock _lock = new();
    private readonly List<Request> _queue = [];

    // Queued or being written.
    private readonly Dictionary<(Guid Session, string Guest), Request> _asked = [];

    private Task? _worker;

    public Task<QuizPlayer> NameAsync(Guid sessionId, string guestId, int? question) => Enqueue(sessionId, guestId, question).Task;

    public void Ask(Guid sessionId, string guestId, int? question) => Enqueue(sessionId, guestId, question);

    // Completes when nothing is queued or being written.
    public Task DrainAsync()
    {
        lock (_lock)
        {
            return _worker ?? Task.CompletedTask;
        }
    }

    public Task StartAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    public async Task StopAsync(CancellationToken cancellationToken)
        => await Task.WhenAny(DrainAsync(), Task.Delay(Timeout.InfiniteTimeSpan, clock, cancellationToken));

    private TaskCompletionSource<QuizPlayer> Enqueue(Guid sessionId, string guestId, int? question)
    {
        lock (_lock)
        {
            if (_asked.TryGetValue((sessionId, guestId), out var already))
            {
                return already.Done;
            }
            var request = new Request(sessionId, guestId, question, new(TaskCreationOptions.RunContinuationsAsynchronously));
            _asked.Add((sessionId, guestId), request);
            _queue.Add(request);
            if (_worker is null)
            {
                // The worker serves every request that comes, so it takes on nothing of the one that started it.
                using (ExecutionContext.SuppressFlow())
                {
                    _worker = Task.Run(WorkAsync);
                }
            }
            return request.Done;
        }
    }

    private async Task WorkAsync()
    {
        while (NextBatch() is { Count: > 0 } batch)
        {
            await NameBatchAsync(batch[0].SessionId, batch);
        }
    }

    // The oldest request's session, up to BATCH of its requests; none, and no worker any more, when nothing is queued.
    private List<Request> NextBatch()
    {
        lock (_lock)
        {
            if (_queue.Count == 0)
            {
                _worker = null;
                return [];
            }
            var sessionId = _queue[0].SessionId;
            var batch = _queue.Where(r => r.SessionId == sessionId).Take(BATCH).ToList();
            var taken = batch.ToHashSet();
            _queue.RemoveAll(taken.Contains);
            return batch;
        }
    }

    // Never throws: whatever happens is every request's answer.
    private async Task NameBatchAsync(Guid sessionId, List<Request> batch)
    {
        try
        {
            var players = await WriteAsync(sessionId, batch);
            Finish(batch, request => request.Done.SetResult(players[request.GuestId]));
        }
        catch (Exception e)
        {
            logger.LogError(e, "Names for {Count} guests of session {SessionId} could not be made", batch.Count, sessionId);
            Finish(batch, request =>
            {
                request.Done.SetException(e);
                // Seen, though a request that didn't wait has nobody to see it.
                _ = request.Done.Task.Exception;
            });
        }
    }

    private void Finish(List<Request> batch, Action<Request> complete)
    {
        lock (_lock)
        {
            foreach (var request in batch)
            {
                _asked.Remove((request.SessionId, request.GuestId));
            }
        }
        batch.ForEach(complete);
    }

    // The batch's players by guest: the rows there are, and new ones written in one transaction. A clash with a chosen name
    // or with another server writes nothing, and the batch is read and named again.
    private async Task<Dictionary<string, QuizPlayer>> WriteAsync(Guid sessionId, List<Request> batch)
    {
        var attempt = 0;
        while (true)
        {
            attempt++;
            await using var scope = scopes.CreateAsyncScope();
            var services = scope.ServiceProvider;
            var db = services.GetRequiredService<AppDbContext>();
            var writes = services.GetRequiredService<QuizNameWrites>();
            var guests = batch.Select(r => r.GuestId).ToList();
            var players = await db.QuizPlayers.AsNoTracking()
                .Where(p => p.SessionId == sessionId && guests.Contains(p.GuestId))
                .ToDictionaryAsync(p => p.GuestId, StringComparer.Ordinal);
            var unnamed = batch.Where(r => !players.ContainsKey(r.GuestId)).ToList();
            if (unnamed.Count == 0)
            {
                return players;
            }
            var taken = (await db.QuizPlayers.AsNoTracking().Where(p => p.SessionId == sessionId).Select(p => p.NameKey).ToListAsync())
                .ToHashSet(StringComparer.Ordinal);
            var added = unnamed.Select(request => New(request, taken)).ToList();
            try
            {
                using var turn = await services.GetRequiredService<IQuizNameGate>().EnterAsync();
                db.QuizPlayers.AddRange(added);
                await using var transaction = await db.Database.BeginTransactionAsync();
                // One server's batch at a time on Postgres: two, each holding names the other wants, would deadlock.
                await db.LockAsync($"quiz-names:{sessionId}");
                await db.SaveChangesAsync();
                await transaction.CommitAsync();
            }
            catch (DbUpdateException error) when (attempt < ATTEMPTS && writes.IsClash(error))
            {
                continue;
            }
            added.ForEach(player => players.Add(player.GuestId, player));
            await AnnounceAsync(writes, sessionId);
            return players;
        }
    }

    // The names are committed, so a room that couldn't be told is no failure of the requests.
    private async Task AnnounceAsync(QuizNameWrites writes, Guid sessionId)
    {
        try
        {
            await writes.AnnounceAsync(sessionId);
        }
        catch (Exception e)
        {
            logger.LogError(e, "The room of session {SessionId} could not be told of new names", sessionId);
        }
    }

    private QuizPlayer New(Request request, HashSet<string> taken)
    {
        var name = QuizSuggestions.Next(RandomNumberGenerator.GetInt32, taken);
        var key = QuizNames.KeyOf(name);
        taken.Add(key);
        return new QuizPlayer
        {
            Id = Guid.NewGuid(),
            SessionId = request.SessionId,
            GuestId = request.GuestId,
            Name = name,
            NameKey = key,
            Assigned = true,
            FromQuestion = request.Question,
            CreatedAt = clock.GetUtcNow(),
        };
    }

    public sealed class Seam : IComponentFactory<IQuizNaming>
    {
        public IQuizNaming Build(IComponentResolver c) => c.Resolve<QuizNaming>();
    }

    public sealed class HostedSeam : IComponentFactory<IHostedService>
    {
        public IHostedService Build(IComponentResolver c) => c.Resolve<QuizNaming>();
    }

    private sealed record Request(Guid SessionId, string GuestId, int? Question, TaskCompletionSource<QuizPlayer> Done);
}
