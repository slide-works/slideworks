using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;

namespace SlideWorks.WebApi.Features.Polls;

// A guest's answers (V5). Every check runs before anything is queued, in this order: no session for the code, or a guest
// not on the live session's roster, is NoSession before anything else, so a guessed code or guest id learns nothing; then
// the guest's 30 a minute (D18); then stale (no open round, another round, another revision, a round of another shape); then the picks' rules
// (AnswerRules), or on a question (SW-10 C2) the values' rules of its type. An answer that passes goes to the batching writer (IRoundAnswerWriter), which checks the round and the
// revision again inside its commit, so an answer to a round that closed meanwhile comes back stale too, never as a 400. A
// known code that isn't live has no poll: its view is empty and an answer to it is stale.
[RegisterPerRequest(For = typeof(IPollAnswers))]
public class PollAnswers(AppDbContext db, GuestPollViews views, PollRows rows, AnswerLimiter limiter, IRoundAnswerWriter writer, IRoundValuesWriter valuesWriter) : IPollAnswers
{
    private const string OPTIONS_SLOT = "options";

    public async Task<AnswerResult> SubmitAsync(string code, string guestId, AnswerRequest request, string? language)
    {
        var seat = await views.SeatAsync(code, guestId);
        if (seat is null)
        {
            return new AnswerResult.NoSession();
        }
        if (seat.SessionId is not { } sessionId)
        {
            return await StaleAsync(seat, code, guestId, language);
        }
        if (!limiter.TryAcquire(guestId))
        {
            return new AnswerResult.Limited();
        }
        var round = await rows.OpenRoundAsync(sessionId);
        if (round?.OpenedAt is null || !Guid.TryParse(request.Round, out var asked) || asked != round.Id)
        {
            return await StaleAsync(seat, code, guestId, language);
        }
        var mine = await views.MineAsync(round.Id, guestId);
        if ((mine?.Revision ?? 0) != request.Revision)
        {
            return await StaleAsync(seat, code, guestId, language);
        }
        var settings = await rows.RoundSettingsAsync(round);
        var slide = await db.Slides.AsNoTracking()
            .Where(s => s.Id == round.SlideId)
            .Select(s => new { s.DeckId, s.Position, s.Layout, s.SlotsJson })
            .SingleAsync();
        // A round whose shape is not the slide's now takes no answer, as a closed one: the guest's page is of another question.
        if (!PollReader.IsCurrent(round, PollReader.ShapeOf(slide.Layout, slide.SlotsJson)))
        {
            return await StaleAsync(seat, code, guestId, language);
        }
        if (QuestionTypes.Find(slide.Layout) is { } type)
        {
            var (_, texts) = PollReader.ContentOf(slide.Layout, slide.SlotsJson);
            if (request.Values is not { } values)
            {
                return new AnswerResult.Invalid(AnswerBody.VALUES_REQUIRED);
            }
            if (type.Check(PollReader.AskOf(slide.Layout, slide.SlotsJson)!, texts.Count, values) is { } refused)
            {
                return new AnswerResult.Invalid(refused);
            }
            var asQuestion = new PollRoundRef(slide.DeckId, PollKind.Slide, slide.Position + 1, round.SlideId, sessionId.ToString(), round.Id.ToString(), texts.Count);
            return await valuesWriter.ReplaceValuesAsync(asQuestion, guestId, values, request.Revision) is RoundWrite.Written stored
                ? new AnswerResult.Accepted(stored.Picks, stored.Revision, Values: values)
                : await StaleAsync(seat, code, guestId, language);
        }
        if (request.Picks is not { } sent)
        {
            return new AnswerResult.Invalid(AnswerBody.PICKS_REQUIRED);
        }
        var optionCount = OptionCountOf(slide.SlotsJson);
        var open = settings.Answers is PollAnswersForm.Text or PollAnswersForm.Cloud;
        if (open)
        {
            if (sent.Count > 0)
            {
                return new AnswerResult.Invalid("picks: an open question takes text, not options");
            }

            if (OpenAnswers.Problem(request.Text) is { } problem)
            {
                return new AnswerResult.Invalid(problem);
            }
        }
        else if (AnswerRules.Check(sent, settings, optionCount) is { } broken)
        {
            return new AnswerResult.Invalid(broken);
        }

        var target = new PollRoundRef(slide.DeckId, PollKind.Slide, slide.Position + 1, round.SlideId, sessionId.ToString(), round.Id.ToString(), optionCount);
        var text = open ? OpenAnswers.Clean(request.Text!) : null;
        var picks = open ? Array.Empty<int>() : sent.Order().ToArray();
        if (await writer.ReplaceAsync(target, guestId, picks, request.Revision, text) is not RoundWrite.Written written)
        {
            return await StaleAsync(seat, code, guestId, language);
        }

        return new AnswerResult.Accepted(written.Picks, written.Revision, written.Text);
    }

    public async Task<GuestPollView?> ViewAsync(string code, string guestId, string? language)
    {
        var seat = await views.SeatAsync(code, guestId);
        return seat is null ? null : await views.ViewAsync(seat, code, guestId, language);
    }

    public Task<MyAnswer?> MineAsync(string roundId, string guestId)
        => Guid.TryParse(roundId, out var id) ? views.MineAsync(id, guestId) : Task.FromResult<MyAnswer?>(null);

    public async Task<string?> CanWatchAsync(string code, string guestId)
    {
        if (await views.SeatAsync(code, guestId) is not { SessionId: { } sessionId })
        {
            return null;
        }
        var round = await rows.OpenRoundAsync(sessionId);
        if (round?.OpenedAt is null || (await rows.RoundSettingsAsync(round)).Results != PollResults.AfterAnswer)
        {
            return null;
        }
        return await views.MineAsync(round.Id, guestId) is null ? null : round.Id.ToString();
    }

    private async Task<AnswerResult> StaleAsync(GuestSeat seat, string code, string guestId, string? language)
        => new AnswerResult.Stale(await views.ViewAsync(seat, code, guestId, language));

    // The poll slide's option count, from its options slot (V1).
    private static int OptionCountOf(string slotsJson)
    {
        using var slots = JsonDocument.Parse(slotsJson);
        return slots.RootElement.GetProperty(OPTIONS_SLOT).GetArrayLength();
    }
}
