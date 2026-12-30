using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Tests.Support;

// IQuizRounds for tests that need a quiz without the real lifecycle: each test sets the view a deck's slide answers with,
// and every presenter action returns it, or throws ConflictException with the code set by RefuseWith. A slide with no view
// is NotFoundException. Every call is recorded per deck, in order, as "Start 3", "Arrive 3 step 1" or "EndSession"; the due
// calls, which have no deck, are recorded in Due; they return false unless SetDue named the round. CloseWithoutView makes
// that slide's CloseAsync return null. ArriveAsync asks isCurrent and records nothing when it answers false. The app, and so this fake, is shared by every test in a fixture: each
// test uses deck ids of its own, and a test that calls RefuseWith calls RefuseWith(null) when it is done.
public sealed class FakeQuizRounds : IQuizRounds
{
    private readonly Lock _gate = new();
    private readonly Dictionary<(string Deck, int Slide), PollControlView> _views = [];
    private readonly List<(string Deck, string Call)> _calls = [];
    private readonly List<(string Call, Guid Round)> _due = [];
    private readonly List<object> _bodies = [];
    private readonly HashSet<Guid> _changing = [];
    private readonly HashSet<(string Deck, int Slide)> _viewless = [];
    private string? _refusal;

    public static void AddTo(IServiceCollection services)
        => services.AddSingleton<FakeQuizRounds>().AddSingleton<IQuizRounds>(provider => provider.GetRequiredService<FakeQuizRounds>());

    public void Set(string deckId, int slide, PollControlView view)
    {
        lock (_gate)
        {
            _views[(deckId, slide)] = view;
        }
    }

    public void RefuseWith(string? code)
    {
        lock (_gate)
        {
            _refusal = code;
        }
    }

    // OpenDueAsync and CloseDueAsync return true for this round.
    public void SetDue(Guid roundId)
    {
        lock (_gate)
        {
            _changing.Add(roundId);
        }
    }

    public void CloseWithoutView(string deckId, int slide)
    {
        lock (_gate)
        {
            _viewless.Add((deckId, slide));
        }
    }

    public IReadOnlyList<string> CallsFor(string deckId)
    {
        lock (_gate)
        {
            return [.. _calls.Where(c => c.Deck == deckId).Select(c => c.Call)];
        }
    }

    // The bodies of the presenter's actions, in order.
    public IReadOnlyList<object> Bodies
    {
        get
        {
            lock (_gate)
            {
                return [.. _bodies];
            }
        }
    }

    public IReadOnlyList<(string Call, Guid Round)> Due
    {
        get
        {
            lock (_gate)
            {
                return [.. _due];
            }
        }
    }

    public Task<PollControlView> StartAsync(string deckId, int slide, QuizActionRequest at) => ActAsync("Start", deckId, slide, at);

    public async Task<PollControlView?> CloseAsync(string deckId, int slide, QuizActionRequest at)
    {
        var view = await ActAsync("Close", deckId, slide, at);
        lock (_gate)
        {
            return _viewless.Contains((deckId, slide)) ? null : view;
        }
    }

    public Task<PollControlView> AddTimeAsync(string deckId, int slide, QuizTimeRequest at) => ActAsync("AddTime", deckId, slide, at);

    public Task<PollControlView> ShowAnswerAsync(string deckId, int slide, QuizActionRequest at) => ActAsync("ShowAnswer", deckId, slide, at);

    public Task<PollControlView> ReplayAsync(string deckId, int slide, QuizActionRequest at) => ActAsync("Replay", deckId, slide, at);

    public Task<PollControlView> AgainAsync(string deckId, int slide, QuizAgainRequest at) => ActAsync("Again", deckId, slide, at);

    public async Task ArriveAsync(string deckId, int slide, int step, Func<Task<bool>>? isCurrent = null)
    {
        if (isCurrent is null || await isCurrent())
        {
            await Record(deckId, $"Arrive {slide} step {step}");
        }
    }

    public Task<bool> OpenDueAsync(Guid roundId) => RecordDue("OpenDue", roundId);

    public Task<bool> CloseDueAsync(Guid roundId) => RecordDue("CloseDue", roundId);

    public Task AnnounceAsync(Guid roundId) => RecordDue("Announce", roundId);

    // Runs after each EndSession is recorded, with its deck: a test throws from it to fail a cleanup.
    public Action<string>? OnEndSession { get; set; }

    public Task EndSessionAsync(string deckId, Guid sessionId)
    {
        var recorded = Record(deckId, "EndSession");
        OnEndSession?.Invoke(deckId);
        return recorded;
    }

    private Task Record(string deckId, string call)
    {
        lock (_gate)
        {
            _calls.Add((deckId, call));
        }
        return Task.CompletedTask;
    }

    private Task<bool> RecordDue(string call, Guid roundId)
    {
        lock (_gate)
        {
            _due.Add((call, roundId));
            return Task.FromResult(_changing.Contains(roundId));
        }
    }

    private Task<PollControlView> ActAsync(string action, string deckId, int slide, object body)
    {
        lock (_gate)
        {
            if (!_views.TryGetValue((deckId, slide), out var view))
            {
                throw new NotFoundException("Quiz not found");
            }
            if (_refusal != null)
            {
                throw new ConflictException(_refusal);
            }
            _calls.Add((deckId, $"{action} {slide}"));
            _bodies.Add(body);
            return Task.FromResult(view);
        }
    }
}
