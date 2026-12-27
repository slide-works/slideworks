using System.Collections.Concurrent;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Quiz.Contracts;

namespace SlideWorks.WebApi.Tests.Support;

// IQuizGuestViews for tests of the hand-over: the part set for a guest, around the activity it is given; null when the
// activity has no quiz or no part is set. Shared by a fixture, so each test uses guests of its own.
public sealed class FakeQuizGuestViews : IQuizGuestViews
{
    private readonly ConcurrentDictionary<string, QuizGuest> _guests = new();

    public static void AddTo(IServiceCollection services)
        => services.AddSingleton<FakeQuizGuestViews>().AddSingleton<IQuizGuestViews>(provider => provider.GetRequiredService<FakeQuizGuestViews>());

    public void Set(string guestId, QuizGuest guest) => _guests[guestId] = guest;

    public Task<GuestPollView?> GuestAsync(string deckId, Guid sessionId, string guestId, PollActivity activity)
        => Task.FromResult(activity.Quiz is not null && _guests.TryGetValue(guestId, out var guest)
            ? new GuestPollView(activity, null, null, false, Quiz: guest)
            : null);
}
