using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// "Hidden means hidden" for a quick poll (SW-619 C4, C6), on the wire: what a guest's connection receives when it joins,
// from the audience feed and from the tally pump, the replies to its own answers, its reads and a new round. The rounds are
// QuickPollSeed's and the answers go through the real route, writer, tallies, pump and publisher. Only the presenter's view
// is stood in (IQuickPollControls), with the settings and round the test set.
[TestFixture]
[CancelAfter(60000)]
public class QuickPollPrivacyTests : PollTestFixture
{
    private QuickPollSeed Quick => new(Factory.Services);

    private SettableControls Controls => Factory.Services.GetRequiredService<SettableControls>();

    protected override void ConfigurePollServices(IServiceCollection services)
        => services.AddSingleton<SettableControls>().AddSingleton<IQuickPollControls>(provider => provider.GetRequiredService<SettableControls>());

    [TestCase(QuickPreset.YesNo)]
    [TestCase(QuickPreset.Rating)]
    [TestCase(QuickPreset.Number)]
    public async Task Frames_WhenResultsAreHidden_ShouldCarryNoCounts(QuickPreset preset)
    {
        var room = await RoomAsync(preset, hideResults: true);
        await using var presenter = await WatchAsync(room);
        await using var guest = await GuestClient.ConnectAsync(Factory);
        var seen = new List<JsonElement>();

        // Joining.
        var joined = await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", room.Seeded.Code);
        seen.Add(joined);
        joined.GetProperty("activity").GetProperty("round").GetString().ShouldBe(room.Round);

        // The answer's reply, then the pump's own tally for it.
        seen.Add(await AnswerAsync(guest, room, room.Round, 0));
        await ReadUntilAsync(guest, seen, frame => IsTally(frame, room.Round, 1));

        // Two more answer, and the poll is published once more.
        await using var second = await JoinAsync(room);
        await using var third = await JoinAsync(room);
        await AnswerAsync(second, room, room.Round, 1);
        await AnswerAsync(third, room, room.Round, 1);
        await PublishAsync(room);
        var frames = await FramesUntilMarkerAsync(guest, room);
        frames.ShouldContain(frame => IsTally(frame, room.Round, 3));
        seen.AddRange(frames);

        // A reload, and the reply to a refused answer.
        seen.Add(await BodyAsync(await guest.GetPollAsync(room.Seeded.Code)));
        var stale = await guest.AnswerAsync(room.Seeded.Code, RequestFor(room, room.Round, 1, revision: 0));
        stale.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        seen.Add(await BodyAsync(stale));

        // Only an "after answering" poll may be watched, which a quick poll never is.
        await Should.ThrowAsync<HubException>(() => guest.WatchPollAsync(room.Seeded.Code));

        seen.ShouldAllBe(frame => !CarriesCounts(frame));
        // The presenter's own pages get them (C6).
        await ShouldReceiveControlWithCountsAsync(presenter, room, 3);
    }

    [TestCase(QuickPreset.YesNo)]
    [TestCase(QuickPreset.Rating)]
    public async Task Frames_WhenANewRoundOpensHidden_ShouldCarryNoCounts(QuickPreset preset)
    {
        var room = await RoomAsync(preset, hideResults: true);
        await using var guest = await JoinAsync(room);
        await AnswerAsync(guest, room, room.Round, 0);
        await Quick.CloseAsync(Guid.Parse(room.Round));
        var second = (await Quick.RoundAsync(room.Quick.Id)).Id.ToString();
        Controls.Show(room, second, number: 2);
        await RefreshAudienceAsync(room.Seeded.DeckId);
        await using var late = await GuestClient.ConnectAsync(Factory);
        var joined = await late.Connection.InvokeAsync<JsonElement>("JoinAudience", room.Seeded.Code);
        await AnswerAsync(late, room, second, 1);
        await PublishAsync(room);

        var frames = await FramesUntilMarkerAsync(guest, room);
        var lateFrames = await FramesUntilMarkerAsync(late, room, publishMarker: false);
        var view = await BodyAsync(await guest.GetPollAsync(room.Seeded.Code));

        joined.GetProperty("activity").GetProperty("round").GetString().ShouldBe(second);
        frames.ShouldContain(frame => IsTally(frame, second, 1));
        lateFrames.ShouldContain(frame => IsTally(frame, second, 1));
        view.GetProperty("activity").GetProperty("number").GetInt32().ShouldBe(2);
        // The first round's close showed its result, so only what is of the second may carry none.
        frames.Where(frame => !Mentions(frame, room.Round)).Append(joined).Append(view).Concat(lateFrames)
            .ShouldAllBe(frame => !CarriesCounts(frame));
    }

    // The control for the tests above: with results shown, the same collector sees the counts.
    [TestCase(QuickPreset.YesNo)]
    [TestCase(QuickPreset.Rating)]
    public async Task Frames_WhenResultsAreLive_ShouldCarryCounts(QuickPreset preset)
    {
        var room = await RoomAsync(preset, hideResults: false);
        await using var guest = await JoinAsync(room);
        await AnswerAsync(guest, room, room.Round, 0);
        var seen = new List<JsonElement>();

        await ReadUntilAsync(guest, seen, frame => IsTally(frame, room.Round, 1));

        seen.ShouldContain(frame => CarriesCounts(frame));
    }

    private async Task<Room> RoomAsync(QuickPreset preset, bool hideResults)
    {
        var seeded = await SeedPollAsync();
        Presentations.Set(SettablePresentations.At(seeded.DeckId, seeded.OtherSlide));
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.OtherSlide, preset, hideResults: hideResults);
        var round = (await Quick.RoundAsync(quick.Id)).Id.ToString();
        var room = new Room(seeded, quick, round, hideResults || preset == QuickPreset.Number ? PollResults.AfterClose : PollResults.Live);
        Controls.Show(room, round, number: 1);
        await RefreshAudienceAsync(seeded.DeckId);
        return room;
    }

    private async Task<GuestClient> JoinAsync(Room room)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", room.Seeded.Code);
        return guest;
    }

    private async Task<HubReceiver> WatchAsync(Room room)
    {
        var presenter = await HubReceiver.StartAsync(Factory, SignedInAs);
        await presenter.Connection.InvokeAsync("WatchAudience", room.Seeded.DeckId);
        return presenter;
    }

    // Option 1 or 2 of a choice; 2 or 4 stars; 10 or 90.
    private static AnswerRequest RequestFor(Room room, string round, int which, int revision) => room.Quick.Preset switch
    {
        QuickPreset.Rating => new AnswerRequest(round, null!, revision, Values: [which == 0 ? 2 : 4]),
        QuickPreset.Number => new AnswerRequest(round, null!, revision, Values: [which == 0 ? 10 : 90]),
        _ => new AnswerRequest(round, [which], revision),
    };

    private static async Task<JsonElement> AnswerAsync(GuestClient guest, Room room, string round, int which)
    {
        var response = await guest.AnswerAsync(room.Seeded.Code, RequestFor(room, round, which, revision: 0));
        var body = await BodyAsync(response);
        response.StatusCode.ShouldBe(HttpStatusCode.OK, body.GetRawText());
        return body;
    }

    private Task PublishAsync(Room room)
        => Factory.Services.GetRequiredService<IPollPublisher>().PublishAsync(room.Seeded.DeckId, room.Seeded.OtherSlide);

    private static async Task ReadUntilAsync(GuestClient guest, List<JsonElement> seen, Func<JsonElement, bool> wanted)
    {
        JsonElement frame;
        do
        {
            frame = await guest.NextAudienceAsync();
            seen.Add(frame);
        }
        while (!wanted(frame));
    }

    // Every audience frame the guest received before a marker put on the bus now; the relay forwards in order.
    private async Task<IReadOnlyList<JsonElement>> FramesUntilMarkerAsync(GuestClient guest, Room room, bool publishMarker = true)
    {
        if (publishMarker)
        {
            await Factory.Services.GetRequiredService<IAudienceEvents>().PublishAsync(new AudienceEnded(room.Seeded.DeckId));
        }
        var frames = new List<JsonElement>();
        for (var frame = await guest.NextAudienceAsync(); frame.GetProperty("type").GetString() != "audienceEnded"; frame = await guest.NextAudienceAsync())
        {
            frames.Add(frame);
        }
        return frames;
    }

    private static async Task ShouldReceiveControlWithCountsAsync(HubReceiver presenter, Room room, int answered)
    {
        JsonElement control;
        do
        {
            control = (await HubReceiver.NextPollEventAsync(presenter.NextAudienceAsync)).GetProperty("control");
        }
        while (control.GetProperty("answered").GetInt32() < answered);
        control.GetProperty("round").GetString().ShouldBe(room.Round);
        control.GetProperty("roomSeesCounts").GetBoolean().ShouldBeFalse();
        if (room.Quick.Preset == QuickPreset.YesNo)
        {
            control.GetProperty("counts").EnumerateArray().Select(c => c.GetInt32()).ShouldBe([1, 2]);
        }
        else
        {
            control.GetProperty("results").ValueKind.ShouldBe(JsonValueKind.Object);
        }
    }

    // True when the value, at any depth, holds counts, a question's numbers or a presenter's view. An activity's "results"
    // is its setting, a string.
    private static bool CarriesCounts(JsonElement element) => element.ValueKind switch
    {
        JsonValueKind.Object => element.EnumerateObject().Any(p =>
            ((p.NameEquals("counts") || p.NameEquals("room")) && p.Value.ValueKind == JsonValueKind.Array)
            || p.NameEquals("control")
            || ((p.NameEquals("results") || p.NameEquals("standing")) && p.Value.ValueKind == JsonValueKind.Object)
            || CarriesCounts(p.Value)),
        JsonValueKind.Array => element.EnumerateArray().Any(CarriesCounts),
        _ => false,
    };

    private static bool IsTally(JsonElement frame, string round, int answered)
        => frame.GetProperty("type").GetString() == "pollTally" && frame.GetProperty("round").GetString() == round && frame.GetProperty("answered").GetInt32() == answered;

    private static bool Mentions(JsonElement frame, string round) => frame.GetRawText().Contains(round, StringComparison.Ordinal);

    private static async Task<JsonElement> BodyAsync(HttpResponseMessage response)
        => JsonSerializer.Deserialize<JsonElement>(await response.Content.ReadAsStringAsync());

    private sealed record Room(SeededPoll Seeded, QuickPoll Quick, string Round, PollResults Results);

    // The presenter's view of the quick poll's open round, for the publisher, which counts an open round itself.
    private sealed class SettableControls : IQuickPollControls
    {
        private readonly Dictionary<(string Deck, int Slide), PollControlView> _views = [];

        public void Show(Room room, string round, int number)
        {
            var quick = room.Quick;
            var (question, texts) = PollReader.ContentOf(quick.Layout, quick.SlotsJson);
            var type = QuestionTypes.Find(quick.Layout);
            var view = new PollControlView(
                1, room.Seeded.OtherSlide, round, number, PollPhase.Open, PollSettings.Default with { Results = room.Results },
                question, texts, 0, 0, type is null ? new int[texts.Count] : [],
                PollVisibility.RoomSees(room.Results, revealed: false, closed: false), false, false, [],
                Ask: PollReader.AskOf(quick.Layout, quick.SlotsJson), QuestionType: type,
                Quick: new QuickControl(quick.Id.ToString(), quick.Preset, quick.Typed, Small: false, Dismissed: false, QuickSaved.None));
            lock (_views)
            {
                _views[(room.Seeded.DeckId, room.Seeded.OtherSlide)] = view;
            }
        }

        public Task<PollControlView?> ControlAsync(string deckId, int slide)
        {
            lock (_views)
            {
                return Task.FromResult(_views.GetValueOrDefault((deckId, slide)));
            }
        }
    }
}
