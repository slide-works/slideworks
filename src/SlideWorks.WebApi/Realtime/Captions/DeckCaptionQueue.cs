namespace SlideWorks.WebApi.Realtime.Captions;

// One deck's caption queue (L9): the segments waiting to be taken in, one drain at a time, and what the drain remembers of
// the run so it can keep seq order. Only the drain touches the run fields and the tails; Enqueue and Finish are the lock.
internal sealed class DeckCaptionQueue
{
    public const int RECENT_FINALS = 3;

    private readonly Lock _gate = new();
    private readonly Queue<PendingCaption> _pending = new();
    private readonly List<string> _recent = [];
    private readonly Dictionary<string, Task> _tails = new(StringComparer.Ordinal);
    private long _lastFinalSeq;

    // The run the remembered state belongs to.
    public Guid RunId { get; set; }

    // The seq of the last final taken in for the run. A partial at or below it, and a final at or below it, are late.
    public long LastFinalSeq
    {
        get => Volatile.Read(ref _lastFinalSeq);
        set => Volatile.Write(ref _lastFinalSeq, value);
    }

    // The heard text of the run's last finals, oldest first, for the translator's context.
    public IReadOnlyList<string> Recent => _recent;

    // Starts a run's memory afresh.
    public void StartRun(Guid runId)
    {
        RunId = runId;
        LastFinalSeq = 0;
        _recent.Clear();
    }

    // Remembers a final's heard text, keeping the last RECENT_FINALS.
    public void Remember(string text)
    {
        _recent.Add(text);
        if (_recent.Count > RECENT_FINALS)
        {
            _recent.RemoveAt(0);
        }
    }

    // The send that must finish before the next send to the group starts.
    public Task TailOf(string group) => _tails.GetValueOrDefault(group, Task.CompletedTask);

    public void SetTail(string group, Task tail) => _tails[group] = tail;

    // True when every group's last send has ended; the ended tails are forgotten.
    public bool AllSendsEnded()
    {
        foreach (var group in _tails.Where(entry => entry.Value.IsCompleted).Select(entry => entry.Key).ToList())
        {
            _tails.Remove(group);
        }
        return _tails.Count == 0;
    }

    private bool _draining;
    private bool _retired;

    // False when the queue was retired and the caller must take a new one. startDrain is true when the caller must start the drain.
    public bool TryEnqueue(PendingCaption item, out bool startDrain)
    {
        lock (_gate)
        {
            startDrain = false;
            if (_retired)
            {
                return false;
            }
            _pending.Enqueue(item);
            startDrain = !_draining;
            _draining = true;
            return true;
        }
    }

    // The next segment, or null once none is waiting, when the drain ends; retire then says whether the queue may go too.
    public PendingCaption? Next(Func<bool> mayRetire)
    {
        lock (_gate)
        {
            if (_pending.TryDequeue(out var item))
            {
                return item;
            }
            _draining = false;
            _retired = mayRetire();
            return null;
        }
    }

    public bool Retired
    {
        get
        {
            lock (_gate)
            {
                return _retired;
            }
        }
    }
}
