namespace SlideWorks.LoadTest;

// What every voter shares: the answered count the round had before the run, the number of answers acknowledged so far, the
// samples, and the errors by kind.
public sealed class RunState(int baselineAnswered)
{
    private readonly object _lock = new();
    private readonly List<double> _writeMs = [];
    private readonly List<double> _resultsMs = [];
    private readonly Dictionary<string, int> _errors = new(StringComparer.Ordinal);
    private readonly List<double> _setLanguageMs = [];
    private readonly Dictionary<string, int> _languages = new(StringComparer.Ordinal);
    private int _acknowledged;
    private int _resultsTimedOut;
    private int _dropped;

    private readonly List<StepResult> _steps = [];

    public int BaselineAnswered { get; private set; } = baselineAnswered;

    public int Joined { get; private set; }

    public int Answered { get; private set; }

    public IReadOnlyList<double> WriteMs => Snapshot(_writeMs);

    // Results latencies that arrived; a voter whose wait ran out is counted in ResultsTimedOut and in these at the timeout.
    public IReadOnlyList<double> ResultsMs => Snapshot(_resultsMs);

    public int ResultsReceived { get; private set; }

    public int ResultsTimedOut { get { lock (_lock) { return _resultsTimedOut; } } }

    public IReadOnlyDictionary<string, int> ErrorsByKind()
    {
        lock (_lock)
        {
            return new Dictionary<string, int>(_errors);
        }
    }

    // Voters whose hub connection failed to start, or closed before their tally arrived. Each is also one error, once.
    public int Dropped { get { lock (_lock) { return _dropped; } } }

    public int ErrorCount() => ErrorsByKind().Values.Sum();

    // A guest that is joined, and in which language it reads (null without --languages).
    public void RecordJoined(string? language = null)
    {
        lock (_lock)
        {
            Joined++;
            if (language is not null)
            {
                _languages[language] = _languages.GetValueOrDefault(language) + 1;
            }
        }
    }

    // How long a SetLanguage call took, from the invoke to its answer.
    public void RecordSetLanguage(double ms)
    {
        lock (_lock)
        {
            _setLanguageMs.Add(ms);
        }
    }

    public IReadOnlyList<double> SetLanguageMs => Snapshot(_setLanguageMs);

    // Guests that joined, by the language they read in; empty without --languages.
    public IReadOnlyDictionary<string, int> GuestsByLanguage()
    {
        lock (_lock)
        {
            return new Dictionary<string, int>(_languages);
        }
    }

    // The voter's answer got its 200. Returns the tally the voter should wait for: the baseline plus every answer
    // acknowledged up to and including this one, which all committed before they were acknowledged.
    public int RecordWrite(double ms)
    {
        lock (_lock)
        {
            Answered++;
            _writeMs.Add(ms);
            return BaselineAnswered + ++_acknowledged;
        }
    }

    // A new round starts with no answers in it, so the tallies are counted from 0 again.
    public void StartRound()
    {
        lock (_lock)
        {
            BaselineAnswered = 0;
            _acknowledged = 0;
        }
    }

    // What the presenter's actions (--then) brought, in order.
    public IReadOnlyList<StepResult> Steps { get { lock (_lock) { return [.. _steps]; } } }

    public void RecordStep(StepResult step)
    {
        lock (_lock)
        {
            _steps.Add(step);
        }
    }

    // What each presenter's screen received (--screens, --slow-screen); empty without them.
    public IReadOnlyList<ScreenResult> Screens { get; set; } = [];

    public void RecordResults(double ms)
    {
        lock (_lock)
        {
            ResultsReceived++;
            _resultsMs.Add(ms);
        }
    }

    public void RecordResultsTimeout(double timeoutMs)
    {
        lock (_lock)
        {
            _resultsTimedOut++;
            _resultsMs.Add(timeoutMs);
        }
    }

    // The answers not accepted in a run against a round with a time limit (--last).
    private int _refusedLate;
    private int _refusedInTime;
    private int _answersFailed;
    private int _noRound;
    private int _lateSentEarly;
    private double? _earliestLateMsBeforeEnd;

    public void RecordRefusedLate(double sentMsBeforeEnd)
    {
        lock (_lock)
        {
            _refusedLate++;
            if (sentMsBeforeEnd > LoadReport.WRITE_P95_LIMIT_MS)
            {
                _lateSentEarly++;
            }
            _earliestLateMsBeforeEnd = Math.Max(sentMsBeforeEnd, _earliestLateMsBeforeEnd ?? sentMsBeforeEnd);
        }
    }

    public void RecordRefusedInTime()
    {
        lock (_lock)
        {
            _refusedInTime++;
        }
    }

    public void RecordAnswerFailed()
    {
        lock (_lock)
        {
            _answersFailed++;
        }
    }

    public void RecordNoRound()
    {
        lock (_lock)
        {
            _noRound++;
        }
    }

    public TimeLimitResult TimeLimit()
    {
        lock (_lock)
        {
            return new TimeLimitResult(Answered, _refusedLate, _refusedInTime, _answersFailed, _noRound, _lateSentEarly, _earliestLateMsBeforeEnd);
        }
    }

    public void RecordDropped()
    {
        lock (_lock)
        {
            _dropped++;
        }
    }

    public void RecordError(string kind)
    {
        lock (_lock)
        {
            _errors[kind] = _errors.GetValueOrDefault(kind) + 1;
        }
    }

    private List<double> Snapshot(List<double> samples)
    {
        lock (_lock)
        {
            return [.. samples];
        }
    }
}
