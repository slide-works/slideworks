namespace SlideWorks.WebApi.Realtime.Captions;

// One deck's caption queue (L9): the segments waiting to be taken in, one drain at a time, and what the drain remembers of
// the run so it can keep seq order. Every member takes the gate, so the room-change cleanup can run beside the drain.
// The work is bounded: the waiting segments plus the work in flight (the segment being taken in, the sends not yet ended)
// stay within MAX_PENDING. Past it the oldest waiting partials go first, and a final only goes when no partial is left.
internal sealed class DeckCaptionQueue
{
    // The cleanup window (D4): the run's last 20 finals as sent, and at most this many characters of them.
    public const int RECENT_FINALS = 20;

    public const int WINDOW_CHARACTERS = 1500;

    public const int MAX_PENDING = 50;

    private readonly Lock _gate = new();
    private readonly List<PendingCaption> _pending = [];
    private readonly List<string> _recent = [];
    private readonly Dictionary<string, Task> _tails = new(StringComparer.Ordinal);
    private Guid _runId;
    private long _lastFinalSeq;
    private bool _draining;
    private bool _retired;
    private int _inFlight;
    private bool _partialTranslating;
    private long? _partialStartedAt;
    private bool _screenKnown;
    private string? _screen;

    // The run the remembered state belongs to.
    public Guid RunId
    {
        get
        {
            lock (_gate)
            {
                return _runId;
            }
        }
    }

    // The seq of the last final taken in for the run. A partial at or below it is late.
    public long LastFinalSeq
    {
        get
        {
            lock (_gate)
            {
                return _lastFinalSeq;
            }
        }
        set
        {
            lock (_gate)
            {
                _lastFinalSeq = value;
            }
        }
    }

    // The text sent for the run's last RECENT_FINALS finals, oldest first.
    public IReadOnlyList<string> Recent
    {
        get
        {
            lock (_gate)
            {
                return [.. _recent];
            }
        }
    }

    // Recent trimmed from the oldest to at most WINDOW_CHARACTERS characters in all: what cleanup sees.
    public IReadOnlyList<string> Window
    {
        get
        {
            lock (_gate)
            {
                var first = 0;
                var length = _recent.Sum(text => text.Length);
                while (first < _recent.Count && length > WINDOW_CHARACTERS)
                {
                    length -= _recent[first].Length;
                    first++;
                }
                return [.. _recent.Skip(first)];
            }
        }
    }

    // What the queue holds: segments waiting, remembered finals, and group tails.
    public (int Pending, int Recent, int Tails) Footprint
    {
        get
        {
            lock (_gate)
            {
                return (_pending.Count, _recent.Count, _tails.Count);
            }
        }
    }

    // The work in flight: the segment being taken in and the sends not yet ended.
    public int InFlight
    {
        get
        {
            lock (_gate)
            {
                return _inFlight;
            }
        }
    }

    // The partial throttle (SW-1354): true, and the throttle taken, when no partial translation of the deck is in flight and at
    // least interval has passed since the last one started (timestamps from TimeProvider.GetTimestamp). EndPartialTranslation
    // lets the next one start.
    public bool TryStartPartialTranslation(long now, long interval)
    {
        lock (_gate)
        {
            if (_partialTranslating || (_partialStartedAt is { } started && now - started < interval))
            {
                return false;
            }
            _partialTranslating = true;
            _partialStartedAt = now;
            return true;
        }
    }

    public void EndPartialTranslation()
    {
        lock (_gate)
        {
            _partialTranslating = false;
        }
    }

    // The big screen's captions language as last read for the run (null: as heard), so a partial the throttle holds back
    // knows whether the screen takes it raw. Unknown until the first read.
    public bool TryGetScreen(out string? screen)
    {
        lock (_gate)
        {
            screen = _screen;
            return _screenKnown;
        }
    }

    public void SetScreen(string? screen)
    {
        lock (_gate)
        {
            _screen = screen;
            _screenKnown = true;
        }
    }

    // Counts a piece of work (a send) as in flight until EndWork.
    public void BeginWork()
    {
        lock (_gate)
        {
            _inFlight++;
        }
    }

    public void EndWork()
    {
        lock (_gate)
        {
            _inFlight--;
        }
    }

    // Starts a run's memory afresh.
    public void StartRun(Guid runId)
    {
        lock (_gate)
        {
            _runId = runId;
            _lastFinalSeq = 0;
            _recent.Clear();
            _partialStartedAt = null;
            _screenKnown = false;
            _screen = null;
        }
    }

    // The room moved to another run: forget the old run's memory, tails and waiting segments at once.
    public void Reset(Guid runId)
    {
        lock (_gate)
        {
            StartRun(runId);
            _tails.Clear();
            _pending.Clear();
        }
    }

    // Drops everything the queue holds and refuses new segments: the room is off, so a later run takes a new queue.
    public void Retire()
    {
        lock (_gate)
        {
            _retired = true;
            _runId = Guid.Empty;
            _lastFinalSeq = 0;
            _recent.Clear();
            _tails.Clear();
            _pending.Clear();
        }
    }

    // Remembers a final's heard text, keeping the last RECENT_FINALS.
    public void Remember(string text)
    {
        lock (_gate)
        {
            _recent.Add(text);
            if (_recent.Count > RECENT_FINALS)
            {
                _recent.RemoveAt(0);
            }
        }
    }

    // Appends a send to the group's chain, atomically: next gets the send that must finish before it (the group's tail) and
    // returns the new send, which becomes the tail. Two callers cannot take the same tail. The new send starts after the
    // lock is released, on the caller's thread and up to its first await, as a plain call would, so next's code never runs under it.
    public void Chain(string group, Func<Task, Task> next)
    {
        Task<Task> start;
        lock (_gate)
        {
            var before = _tails.GetValueOrDefault(group, Task.CompletedTask);
            start = new Task<Task>(() => next(before));
            _tails[group] = start.Unwrap();
        }
        start.RunSynchronously(TaskScheduler.Default);
    }

    // True when every group's last send has ended; the ended tails are forgotten.
    public bool AllSendsEnded()
    {
        lock (_gate)
        {
            foreach (var group in _tails.Where(entry => entry.Value.IsCompleted).Select(entry => entry.Key).ToList())
            {
                _tails.Remove(group);
            }
            return _tails.Count == 0;
        }
    }

    // False when the queue was retired and the caller must take a new one. startDrain is true when the caller must start the
    // drain. Over MAX_PENDING the oldest partials are dropped, then the oldest finals; the counts say how many went.
    public bool TryEnqueue(PendingCaption item, out bool startDrain, out int droppedPartials, out int droppedFinals)
    {
        lock (_gate)
        {
            startDrain = false;
            droppedPartials = 0;
            droppedFinals = 0;
            if (_retired)
            {
                return false;
            }
            _pending.Add(item);
            while (_pending.Count > 0 && _pending.Count + _inFlight > MAX_PENDING)
            {
                var partial = _pending.FindIndex(pending => pending.Segment.Kind == CaptionKind.Partial);
                if (partial >= 0)
                {
                    droppedPartials++;
                    _pending.RemoveAt(partial);
                }
                else
                {
                    droppedFinals++;
                    _pending.RemoveAt(0);
                }
            }
            startDrain = !_draining;
            _draining = true;
            return true;
        }
    }

    // The next segment, counted in flight until the caller's EndWork, or null when none is waiting. A null does not end the drain:
    // the caller then reads the room (which may be a call to another pod, so not under this queue's lock) and calls TryEndDrain.
    public PendingCaption? Next()
    {
        lock (_gate)
        {
            if (_pending.Count > 0)
            {
                var item = _pending[0];
                _pending.RemoveAt(0);
                _inFlight++;
                return item;
            }
            return null;
        }
    }

    // Ends the drain when nothing came in since Next returned null (false when something did: the caller drains on). roomIsOff,
    // read by the caller before, retires the queue too, so a later run takes a new one. A room that went Off after that read
    // retires the queue itself (the pipeline's room-change handler), so a stale read here only keeps an empty queue a little longer.
    public bool TryEndDrain(bool roomIsOff)
    {
        lock (_gate)
        {
            if (_pending.Count > 0)
            {
                return false;
            }
            _draining = false;
            _retired = _retired || roomIsOff;
            return true;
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
