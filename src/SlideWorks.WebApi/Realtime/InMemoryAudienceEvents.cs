using System.Collections.Immutable;
using System.Threading.Channels;
using Agoda.IoC.Core;

namespace SlideWorks.WebApi.Realtime;

// One unbounded channel and one pump task per subscriber: Publish only enqueues, so it never waits for a handler.
// Disposing a subscription removes it before the next publish and stops its pump.
[RegisterSingleton(For = typeof(IAudienceEvents))]
public sealed class InMemoryAudienceEvents(ILogger<InMemoryAudienceEvents> logger) : IAudienceEvents, IDisposable
{
    private ImmutableList<Subscription> _subscriptions = [];

    public Task PublishAsync(AudienceEvent audienceEvent)
    {
        foreach (var subscription in _subscriptions.Where(s => s.Wants(audienceEvent)))
        {
            _ = subscription.Enqueue(audienceEvent);
        }
        return Task.CompletedTask;
    }

    public Task PublishDeliveredAsync(AudienceEvent audienceEvent)
        => Task.WhenAll(_subscriptions.Where(s => s.Wants(audienceEvent)).Select(s => s.Enqueue(audienceEvent)).ToList());

    public IDisposable Subscribe(string? deckId, Func<AudienceEvent, Task> handler)
    {
        var subscription = new Subscription(deckId, handler, logger, Remove);
        ImmutableInterlocked.Update(ref _subscriptions, list => list.Add(subscription));
        return subscription;
    }

    public void Dispose()
    {
        foreach (var subscription in _subscriptions)
        {
            subscription.Dispose();
        }
    }

    private void Remove(Subscription subscription)
        => ImmutableInterlocked.Update(ref _subscriptions, list => list.Remove(subscription));

    private sealed class Subscription : IDisposable
    {
        private readonly string? _deckId;
        private readonly Channel<Queued> _queue = Channel.CreateUnbounded<Queued>();
        private readonly CancellationTokenSource _stop = new();
        private readonly Action<Subscription> _remove;
        private int _disposed;

        public Subscription(string? deckId, Func<AudienceEvent, Task> handler, ILogger logger, Action<Subscription> remove)
        {
            _deckId = deckId;
            _remove = remove;
            _ = Task.Run(() => PumpAsync(handler, logger), _stop.Token);
        }

        public bool Wants(AudienceEvent audienceEvent) => _deckId == null || string.Equals(_deckId, audienceEvent.DeckId, StringComparison.Ordinal);

        // Completes when the handler has run for the event (or the subscription went away first).
        public Task Enqueue(AudienceEvent audienceEvent)
        {
            var done = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
            if (!_queue.Writer.TryWrite(new Queued(audienceEvent, done)))
            {
                done.TrySetResult();
            }
            return done.Task;
        }

        public void Dispose()
        {
            if (Interlocked.Exchange(ref _disposed, 1) == 1)
            {
                return;
            }
            _remove(this);
            _stop.Cancel();
            _queue.Writer.TryComplete();
            _stop.Dispose();
        }

        private async Task PumpAsync(Func<AudienceEvent, Task> handler, ILogger logger)
        {
            try
            {
                await foreach (var queued in _queue.Reader.ReadAllAsync(_stop.Token))
                {
                    try
                    {
                        await handler(queued.Event);
                    }
                    // A handler's own cancellation is its failure, not ours: only the subscription's disposal ends the pump.
                    catch (Exception e) when (e is not OperationCanceledException || !_stop.IsCancellationRequested)
                    {
                        logger.LogError(e, "An audience event handler threw for {EventType}", queued.Event.GetType().Name);
                    }
                    finally
                    {
                        queued.Done.TrySetResult();
                    }
                }
            }
            catch (OperationCanceledException)
            {
                // Disposed: stop delivering.
            }
            finally
            {
                while (_queue.Reader.TryRead(out var left))
                {
                    left.Done.TrySetResult();
                }
            }
        }

        private readonly record struct Queued(AudienceEvent Event, TaskCompletionSource Done);
    }
}
