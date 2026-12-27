using System.Collections.Concurrent;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Tests.Support;

// IQuizViews for tests of what hands over to it: the views set for a deck's slide, null for any other. SlotsForGuests gives
// back the slide it was given unless SetSlots set other slots for the deck's slide. Shared by a fixture, so each test uses
// deck ids of its own.
public sealed class FakeQuizViews : IQuizViews
{
    private readonly ConcurrentDictionary<(string Deck, int Slide), PollControlView> _controls = new();
    private readonly ConcurrentDictionary<(string Deck, int Slide), PollActivity> _activities = new();
    private readonly ConcurrentDictionary<(string Deck, int Slide), AudienceSlide> _slots = new();

    public static void AddTo(IServiceCollection services)
        => services.AddSingleton<FakeQuizViews>().AddSingleton<IQuizViews>(provider => provider.GetRequiredService<FakeQuizViews>());

    public void SetControl(string deckId, int slide, PollControlView view) => _controls[(deckId, slide)] = view;

    public void SetActivity(string deckId, int slide, PollActivity activity) => _activities[(deckId, slide)] = activity;

    public void SetSlots(string deckId, AudienceSlide forGuests) => _slots[(deckId, forGuests.Index)] = forGuests;

    public Task<PollControlView?> ControlAsync(string deckId, int slide) => Task.FromResult(_controls.GetValueOrDefault((deckId, slide)));

    public Task<PollActivity?> ActivityAsync(string deckId, Guid sessionId, int slide, string? language)
        => Task.FromResult(_activities.GetValueOrDefault((deckId, slide)));

    public Task<AudienceSlide> SlotsForGuestsAsync(string deckId, AudienceSlide current)
        => Task.FromResult(_slots.GetValueOrDefault((deckId, current.Index)) ?? current);
}
