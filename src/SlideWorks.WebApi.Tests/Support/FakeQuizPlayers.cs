using System.Collections.Concurrent;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Contracts;
using SlideWorks.WebApi.Features.Quiz.Data;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Tests.Support;

// IQuizPlayers for tests of the name routes and of what asks for a guest's player. SetNameAsync accepts the name it is
// given unless Answer set another result, or a refusal to throw, for that guest; SuggestAsync gives "Calm Badger";
// EnsureAsync gives one player per session and guest, stored nowhere else (seed a row when the code reads the database).
// ListAsync and RenameAsync answer what was set for the deck's slide, else NotFoundException. Calls are recorded per
// guest or per deck. Shared by a fixture, so each test uses guests and decks of its own.
public sealed class FakeQuizPlayers : IQuizPlayers
{
    private readonly ConcurrentDictionary<string, Func<QuizNameResult>> _answers = new();
    private readonly ConcurrentDictionary<(Guid Session, string Guest), QuizPlayer> _players = new();
    private readonly ConcurrentDictionary<(string Deck, int Slide), QuizPlayerList> _lists = new();
    private readonly ConcurrentDictionary<(string Deck, int Slide), PollControlView> _views = new();
    private readonly ConcurrentQueue<(string Key, string Call)> _calls = new();

    public static void AddTo(IServiceCollection services)
        => services.AddSingleton<FakeQuizPlayers>().AddSingleton<IQuizPlayers>(provider => provider.GetRequiredService<FakeQuizPlayers>());

    public void Answer(string guestId, Func<QuizNameResult> answer) => _answers[guestId] = answer;

    public void SetList(string deckId, int slide, QuizPlayerList list) => _lists[(deckId, slide)] = list;

    public void SetView(string deckId, int slide, PollControlView view) => _views[(deckId, slide)] = view;

    // The calls about a guest id or a deck id, in order: "SetName Ploy", "Suggest", "Ensure 2", "List 3", "Rename 3 <player>".
    public IReadOnlyList<string> CallsFor(string key) => [.. _calls.Where(c => c.Key == key).Select(c => c.Call)];

    public Task<QuizNameResult> SetNameAsync(string deckId, Guid sessionId, string guestId, string? name)
    {
        _calls.Enqueue((guestId, $"SetName {name}"));
        return Task.FromResult(_answers.TryGetValue(guestId, out var answer) ? answer() : new QuizNameResult.Accepted(name ?? "Ploy"));
    }

    public Task<string> SuggestAsync(Guid sessionId, string guestId)
    {
        _calls.Enqueue((guestId, "Suggest"));
        return Task.FromResult("Calm Badger");
    }

    public Task<QuizPlayer> EnsureAsync(Guid sessionId, string guestId, int? question)
    {
        _calls.Enqueue((guestId, $"Ensure {question}"));
        return Task.FromResult(_players.GetOrAdd((sessionId, guestId), key => new QuizPlayer
        {
            Id = Guid.NewGuid(),
            SessionId = key.Session,
            GuestId = key.Guest,
            Name = "Calm Badger",
            NameKey = "calm badger",
            Assigned = true,
            FromQuestion = question,
        }));
    }

    public Task<QuizPlayerList> ListAsync(string deckId, int slide)
    {
        _calls.Enqueue((deckId, $"List {slide}"));
        return Task.FromResult(_lists.GetValueOrDefault((deckId, slide)) ?? throw new NotFoundException("Quiz not found"));
    }

    public Task<PollControlView> RenameAsync(string deckId, int slide, string player)
    {
        _calls.Enqueue((deckId, $"Rename {slide} {player}"));
        return Task.FromResult(_views.GetValueOrDefault((deckId, slide)) ?? throw new NotFoundException("Player not found"));
    }
}
