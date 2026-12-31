using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Tests.Mcp;
using SlideWorks.WebApi.Tests.Realtime;
using SlideWorks.WebApi.Tests.Support;

namespace SlideWorks.WebApi.Tests.QuickPolls;

// PUT /api/join/{code}/poll/answer on a quick poll's round (SW-619 C4), through the real answers, writer and tallies. The
// quick poll and its rounds are QuickPollSeed's, asked on the deck's first slide (PollSeed's quote), where the presenter is.
[TestFixture]
[CancelAfter(60000)]
public class QuickPollAnswerTests : PollTestFixture
{
    private QuickPollSeed Quick => new(Factory.Services);

    [TestCase(QuickPreset.YesNo, new[] { 1 }, null)]
    [TestCase(QuickPreset.Rating, null, new[] { 4 })]
    [TestCase(QuickPreset.Number, null, new[] { 38 })]
    public async Task Submit_WhenAQuickPollIsOpen_ShouldCountTheAnswer(QuickPreset preset, int[]? picks, int[]? values)
    {
        var (seeded, _, round) = await OpenAsync(preset);
        await using var guest = await JoinAsync(seeded);

        var response = await guest.AnswerAsync(seeded.Code, new AnswerRequest(round, picks!, 0, Values: values));
        var reply = await BodyAsync(response);
        var view = await ViewAsync(guest, seeded);
        var final = (await Quick.CloseAsync(Guid.Parse(round))).Final!;

        response.StatusCode.ShouldBe(HttpStatusCode.OK, reply.GetRawText());
        reply.GetProperty("revision").GetInt32().ShouldBe(1);
        view.GetProperty("tally").GetProperty("answered").GetInt32().ShouldBe(1);
        final.Answered.ShouldBe(1);
        if (preset == QuickPreset.YesNo)
        {
            final.Counts.ShouldBe([0, 1]);
        }
        else
        {
            final.Results.ShouldNotBeNull();
        }
    }

    [TestCase(QuickPreset.YesNo, new[] { 0 }, new[] { 1 }, null, null)]
    [TestCase(QuickPreset.Number, null, null, new[] { 10 }, new[] { 38 })]
    public async Task Submit_WhenTheGuestChangesTheAnswer_ShouldCountOnce(QuickPreset preset, int[]? first, int[]? second, int[]? firstValues, int[]? secondValues)
    {
        var (seeded, _, round) = await OpenAsync(preset);
        await using var guest = await JoinAsync(seeded);
        (await guest.AnswerAsync(seeded.Code, new AnswerRequest(round, first!, 0, Values: firstValues))).StatusCode.ShouldBe(HttpStatusCode.OK);

        var changed = await guest.AnswerAsync(seeded.Code, new AnswerRequest(round, second!, 1, Values: secondValues));
        var reply = await BodyAsync(changed);
        var view = await ViewAsync(guest, seeded);
        var final = (await Quick.CloseAsync(Guid.Parse(round))).Final!;

        changed.StatusCode.ShouldBe(HttpStatusCode.OK, reply.GetRawText());
        reply.GetProperty("revision").GetInt32().ShouldBe(2);
        view.GetProperty("tally").GetProperty("answered").GetInt32().ShouldBe(1);
        final.Answered.ShouldBe(1);
        if (preset == QuickPreset.YesNo)
        {
            final.Counts.ShouldBe([0, 1]);
        }
        else
        {
            final.Guesses.ShouldBe([38]);
        }
    }

    [TestCase(QuickPreset.Abcd, new[] { 2 }, null)]
    [TestCase(QuickPreset.Rating, null, new[] { 5 })]
    [TestCase(QuickPreset.Number, null, new[] { 7 })]
    public async Task Answer_WhenThePageReloads_ShouldComeBack(QuickPreset preset, int[]? picks, int[]? values)
    {
        var (seeded, _, round) = await OpenAsync(preset);
        await using var guest = await JoinAsync(seeded);
        (await guest.AnswerAsync(seeded.Code, new AnswerRequest(round, picks!, 0, Values: values))).StatusCode.ShouldBe(HttpStatusCode.OK);

        var view = await ViewAsync(guest, seeded);

        view.GetProperty("activity").GetProperty("round").GetString().ShouldBe(round);
        var mine = view.GetProperty("mine");
        mine.GetProperty("revision").GetInt32().ShouldBe(1);
        if (picks is not null)
        {
            mine.GetProperty("picks").EnumerateArray().Select(p => p.GetInt32()).ShouldBe(picks);
        }
        else
        {
            mine.GetProperty("values").EnumerateArray().Select(p => p.GetInt32()).ShouldBe(values!);
        }
    }

    [Test]
    public async Task Submit_WhenTheRoundHasClosed_ShouldBeRefusedAsAPollsIs()
    {
        var (seeded, _, round) = await OpenAsync(QuickPreset.YesNo);
        await using var guest = await JoinAsync(seeded);
        await Quick.CloseAsync(Guid.Parse(round));
        await RefreshAudienceAsync(seeded.DeckId);

        var response = await guest.AnswerAsync(seeded.Code, new AnswerRequest(round, [0], 0));
        var body = await BodyAsync(response);

        response.StatusCode.ShouldBe(HttpStatusCode.Conflict, body.GetRawText());
        body.GetProperty("error").GetString().ShouldBe("stale");
        body.GetProperty("current").GetProperty("activity").GetProperty("phase").GetString().ShouldBe("closed");
        body.GetProperty("current").GetProperty("mine").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [TestCase(QuickPreset.Number, 101)]
    [TestCase(QuickPreset.Number, -1)]
    [TestCase(QuickPreset.Rating, 6)]
    public async Task Submit_WhenTheValueIsOutsideTheRange_ShouldBeRefused(QuickPreset preset, int value)
    {
        var (seeded, _, round) = await OpenAsync(preset);
        await using var guest = await JoinAsync(seeded);

        var response = await guest.AnswerAsync(seeded.Code, new AnswerRequest(round, null!, 0, Values: [value]));
        var body = await BodyAsync(response);
        var view = await ViewAsync(guest, seeded);

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest, body.GetRawText());
        body.GetProperty("error").GetString()!.ShouldStartWith("values[0]: must be");
        view.GetProperty("mine").ValueKind.ShouldBe(JsonValueKind.Null);
    }

    [Test]
    public async Task Submit_WhenASecondRoundOpens_ShouldNotShowTheFirstRoundsAnswer()
    {
        var (seeded, quick, first) = await OpenAsync(QuickPreset.YesNo);
        await using var guest = await JoinAsync(seeded);
        (await guest.AnswerAsync(seeded.Code, new AnswerRequest(first, [1], 0))).StatusCode.ShouldBe(HttpStatusCode.OK);
        await Quick.CloseAsync(Guid.Parse(first));
        var second = (await Quick.RoundAsync(quick.Id)).Id.ToString();
        await RefreshAudienceAsync(seeded.DeckId);

        var view = await ViewAsync(guest, seeded);
        var late = await guest.AnswerAsync(seeded.Code, new AnswerRequest(first, [0], 1));
        var answered = await guest.AnswerAsync(seeded.Code, new AnswerRequest(second, [0], 0));

        view.GetProperty("activity").GetProperty("round").GetString().ShouldBe(second);
        view.GetProperty("activity").GetProperty("number").GetInt32().ShouldBe(2);
        view.GetProperty("mine").ValueKind.ShouldBe(JsonValueKind.Null);
        late.StatusCode.ShouldBe(HttpStatusCode.Conflict);
        answered.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await BodyAsync(answered)).GetProperty("revision").GetInt32().ShouldBe(1);
    }

    // The pump publishes the slide the change names, so it has to be the asked-on slide's number now.
    [Test]
    public async Task Submit_WhenTheAskedOnSlideHasMoved_ShouldChangeTheTallyUnderItsNumberNow()
    {
        var (seeded, _, round) = await OpenAsync(QuickPreset.YesNo);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var (isError, moved) = await agent.CallToolAsync("move_slide", new { deck = seeded.DeckId, slide = 1, to = 2 });
        isError.ShouldBeFalse(moved.ToString());
        var changes = new List<PollRoundRef>();
        using var subscription = Factory.Services.GetRequiredService<IPollTallies>().Changed(change =>
        {
            changes.Add(change);
            return Task.CompletedTask;
        });
        await using var guest = await JoinAsync(seeded);

        var response = await guest.AnswerAsync(seeded.Code, new AnswerRequest(round, [0], 0));

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var change = changes.ShouldHaveSingleItem();
        change.Kind.ShouldBe(PollKind.Quick);
        change.Slide.ShouldBe(2);
        change.SlideId.ShouldBeNull();
    }

    // Moved first, so the number it was asked on is not the one it had when it went.
    [Test]
    public async Task Submit_WhenTheAskedOnSlideIsDeleted_ShouldChangeTheTallyUnderTheNumberItWasAskedOn()
    {
        var (seeded, _, round) = await OpenAsync(QuickPreset.YesNo);
        await using var agent = await McpTestClient.ConnectAsAsync(Factory, SignedInAs);
        var (moveFailed, moved) = await agent.CallToolAsync("move_slide", new { deck = seeded.DeckId, slide = 1, to = 2 });
        moveFailed.ShouldBeFalse(moved.ToString());
        var (deleteFailed, deleted) = await agent.CallToolAsync("delete_slide", new { deck = seeded.DeckId, slide = 2 });
        deleteFailed.ShouldBeFalse(deleted.ToString());
        var changes = new List<PollRoundRef>();
        using var subscription = Factory.Services.GetRequiredService<IPollTallies>().Changed(change =>
        {
            changes.Add(change);
            return Task.CompletedTask;
        });
        await using var guest = await JoinAsync(seeded);

        var response = await guest.AnswerAsync(seeded.Code, new AnswerRequest(round, [0], 0));

        response.StatusCode.ShouldBe(HttpStatusCode.OK, (await BodyAsync(response)).GetRawText());
        changes.ShouldHaveSingleItem().Slide.ShouldBe(1);
    }

    // A live deck with an open quick poll of this preset asked on slide 1, where the presenter is.
    private async Task<(SeededPoll Seeded, QuickPoll Quick, string Round)> OpenAsync(QuickPreset preset)
    {
        var seeded = await SeedPollAsync();
        Presentations.Set(SettablePresentations.At(seeded.DeckId, seeded.OtherSlide));
        var quick = await Quick.QuickPollAsync(seeded.DeckId, seeded.SessionId, seeded.OtherSlide, preset);
        var round = await Quick.RoundAsync(quick.Id);
        await RefreshAudienceAsync(seeded.DeckId);
        return (seeded, quick, round.Id.ToString());
    }

    private async Task<GuestClient> JoinAsync(SeededPoll seeded)
    {
        var guest = await GuestClient.ConnectAsync(Factory);
        await guest.Connection.InvokeAsync<JsonElement>("JoinAudience", seeded.Code);
        return guest;
    }

    private static async Task<JsonElement> ViewAsync(GuestClient guest, SeededPoll seeded)
        => await BodyAsync(await guest.GetPollAsync(seeded.Code));

    private static async Task<JsonElement> BodyAsync(HttpResponseMessage response)
        => JsonSerializer.Deserialize<JsonElement>(await response.Content.ReadAsStringAsync());
}
