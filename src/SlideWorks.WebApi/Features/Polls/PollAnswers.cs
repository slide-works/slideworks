using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz;

namespace SlideWorks.WebApi.Features.Polls;

// A guest's answers (V5). Every check runs before anything is queued, in this order: no session for the code, or a guest
// not on the live session's roster, is NoSession before anything else, so a guessed code or guest id learns nothing; then
// the guest's 30 a minute (D18); then stale (no open round, another round, another revision, a round of another shape); then the picks' rules
// (AnswerRules), or on a question (SW-10 C2) the values' rules of its type. An answer that passes goes to the batching writer (IRoundAnswerWriter), which checks the round and the
// revision again inside its commit, so an answer to a round that closed meanwhile comes back stale too, never as a 400. A
// known code that isn't live has no poll: its view is empty and an answer to it is stale. A stale answer whose request
// arrived after its round's time ran out says so (SW-11 C1), whether the round has closed yet or not.
//
// A quiz answer arrived when its body had been read, which is when SubmitAsync is called: points come from that time, so a
// client can't send its headers early and pick later. It is noted as received (IReceivedAnswers) before anything is read,
// for the quiz's close to wait for.
//
// A round that isn't the open poll's may be the quiz's (SW-11 C8). There the first answer that arrives counts: a guest who
// has one in the round sent gets it again, open or closed, whatever this one says. Else the quiz's round must be open, the
// picks exactly one of the question's options. The reply is the guest's own pick and time, never whether it is right.
// Nothing here needs the quiz's settings: an open round takes answers even when they no longer read.
//
// A round that is a quick poll's (SW-619 C4) takes answers as a slide's does, checked against the content on the quick
// poll's row. Its changes are published under the number the slide it was asked on has now. It is never watched
// (CanWatchAsync): no quick poll shows its results only after answering.
//
// An answer never waits for a name: naming a room takes seconds, and its requests are what bring the other answers in. A
// guest without a name is asked one for (IQuizNaming.Ask) once the answer is stored, and the reply goes at once. A repeat
// asks again, as the guest's next read does: the standings leave out an answer whose guest has no player row.
[RegisterPerRequest(For = typeof(IPollAnswers))]
public class PollAnswers(AppDbContext db, GuestPollViews views, PollRows rows, AnswerLimiter limiter, IRoundAnswerWriter writer, IRoundValuesWriter valuesWriter, QuizRoundRows quizRounds, IQuizNaming naming, IReceivedAnswers received, TimeProvider clock) : IPollAnswers
{
    private const string OPTIONS_SLOT = "options";
    private const string PICK_EXACTLY_ONE = "picks: pick exactly one";

    // The most options a quiz question has (C4): the bound on a pick when the slots no longer say how many this one has.
    private const int QUIZ_MAX_OPTIONS = 4;

    public async Task<AnswerResult> SubmitAsync(string code, string guestId, AnswerRequest request, string? language, DateTimeOffset? arrived = null)
    {
        // Both before anything waits.
        var read = clock.GetUtcNow();
        using var receiving = Guid.TryParse(request.Round, out var noted) ? received.Receive(noted) : null;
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
            var other = await SentRoundAsync(sessionId, request.Round);
            if (other?.Kind == PollKind.Quick)
            {
                return await QuickAsync(seat, sessionId, code, guestId, request, language, arrived);
            }
            if (other?.Kind != PollKind.Quiz)
            {
                return await StaleAsync(seat, code, guestId, language, arrived is { } at && other is not null && AnswerWriter.RanOut(other.ClosesAt, other.ClosedAt, at));
            }
            var quiz = await QuizAsync(sessionId, guestId, request, read);
            return quiz.Result ?? await StaleAsync(seat, code, guestId, language, quiz.Late);
        }
        var mine = await views.MineAsync(round.Id, guestId);
        if ((mine?.Revision ?? 0) != request.Revision)
        {
            return await StaleAsync(seat, code, guestId, language, await RanOutAsync(sessionId, request.Round, arrived));
        }
        var slide = await db.Slides.AsNoTracking()
            .Where(s => s.Id == round.SlideId)
            .Select(s => new { s.DeckId, s.Position, s.Layout, s.SlotsJson })
            .SingleAsync();
        // A round whose shape is not the slide's now takes no answer, as a closed one: the guest's page is of another question.
        if (!PollReader.IsCurrent(round, slide.Layout, slide.SlotsJson))
        {
            return await StaleAsync(seat, code, guestId, language, await RanOutAsync(sessionId, request.Round, arrived));
        }
        var target = new RoundContent(slide.DeckId, PollKind.Slide, slide.Position + 1, slide.Layout, slide.SlotsJson);
        return await WriteAsync(seat, code, guestId, request, language, arrived, round, target);
    }

    // An answer to a quick poll's round (SW-619 C4): stale unless that round is open.
    private async Task<AnswerResult> QuickAsync(GuestSeat seat, Guid sessionId, string code, string guestId, AnswerRequest request, string? language, DateTimeOffset? arrived)
    {
        var asked = Guid.Parse(request.Round);
        var found = await (
                from r in db.PollRounds.AsNoTracking()
                where r.Id == asked && r.SessionId == sessionId && r.Kind == PollKind.Quick && r.OpenedAt != null && r.ClosedAt == null
                join q in db.QuickPolls on r.PollId equals q.PollId
                select new
                {
                    Round = r,
                    q.DeckId,
                    q.AskedOnNumber,
                    Position = db.Slides.Where(s => s.Id == q.AskedOnSlideId && s.DeletedAt == null).Select(s => (int?)s.Position).SingleOrDefault(),
                    q.Layout,
                    q.SlotsJson,
                })
            .SingleOrDefaultAsync();
        if (found is null)
        {
            return await StaleAsync(seat, code, guestId, language);
        }
        var mine = await views.MineAsync(asked, guestId);
        if ((mine?.Revision ?? 0) != request.Revision)
        {
            return await StaleAsync(seat, code, guestId, language);
        }
        // The asked-on slide's number now; the number it had when it was asked, once it has been deleted.
        var number = found.Position + 1 ?? found.AskedOnNumber;
        var target = new RoundContent(found.DeckId, PollKind.Quick, number, found.Layout, found.SlotsJson);
        return await WriteAsync(seat, code, guestId, request, language, arrived, found.Round, target);
    }

    // Checks an answer to an open round of this content against its rules, and writes it.
    private async Task<AnswerResult> WriteAsync(GuestSeat seat, string code, string guestId, AnswerRequest request, string? language, DateTimeOffset? arrived, PollRound round, RoundContent content)
    {
        var settings = await rows.RoundSettingsAsync(round);
        if (QuestionTypes.Find(content.Layout) is { } type)
        {
            var (_, texts) = PollReader.ContentOf(content.Layout, content.SlotsJson);
            if (request.Values is not { } values)
            {
                return new AnswerResult.Invalid(AnswerBody.VALUES_REQUIRED);
            }
            if (type.Check(PollReader.AskOf(content.Layout, content.SlotsJson)!, texts.Count, values) is { } refused)
            {
                return new AnswerResult.Invalid(refused);
            }
            var asQuestion = new PollRoundRef(content.DeckId, content.Kind, content.Slide, round.SlideId, round.SessionId.ToString(), round.Id.ToString(), texts.Count);
            var outcome = await valuesWriter.ReplaceValuesAsync(asQuestion, guestId, values, request.Revision, arrived);
            return outcome is RoundWrite.Written stored
                ? new AnswerResult.Accepted(stored.Picks, stored.Revision, Values: values)
                : await StaleAsync(seat, code, guestId, language, outcome is RoundWrite.Late);
        }
        if (request.Picks is not { } sent)
        {
            return new AnswerResult.Invalid(AnswerBody.PICKS_REQUIRED);
        }
        var optionCount = OptionCountOf(content.SlotsJson);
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

        var target = new PollRoundRef(content.DeckId, content.Kind, content.Slide, round.SlideId, round.SessionId.ToString(), round.Id.ToString(), optionCount);
        var text = open ? OpenAnswers.Clean(request.Text!) : null;
        var picks = open ? Array.Empty<int>() : sent.Order().ToArray();
        var result = await writer.ReplaceAsync(target, guestId, picks, request.Revision, text, arrived);
        if (result is not RoundWrite.Written written)
        {
            return await StaleAsync(seat, code, guestId, language, result is RoundWrite.Late);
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

    // An answer to a quiz round. A null Result is stale: the round sent holds none of the guest's and isn't the session's open
    // quiz round, or the writer found it closed or the answer late.
    private async Task<(AnswerResult? Result, bool Late)> QuizAsync(Guid sessionId, string guestId, AnswerRequest request, DateTimeOffset arrived)
    {
        var asked = Guid.Parse(request.Round);
        var open = await quizRounds.UnclosedAsync(sessionId);
        if (open?.Id != asked || open.OpenedAt is null)
        {
            var earlier = await (
                    from answer in db.PollAnswers.AsNoTracking()
                    where answer.RoundId == asked && answer.GuestId == guestId
                    join r in db.PollRounds on answer.RoundId equals r.Id
                    where r.SessionId == sessionId && r.Kind == PollKind.Quiz
                    select new
                    {
                        Answer = answer,
                        r.Question,
                        Named = db.QuizPlayers.Any(p => p.SessionId == sessionId && p.GuestId == guestId),
                    })
                .SingleOrDefaultAsync();
            if (earlier is null)
            {
                var sent = await SentRoundAsync(sessionId, request.Round);
                return (null, sent is not null && (AnswerWriter.RanOut(sent.ClosesAt, sent.ClosedAt, arrived) || AnswerWriter.MissedTheClose(sent.OpenedAt, sent.ClosedAt, arrived)));
            }
            Name(earlier.Named, sessionId, guestId, earlier.Question);
            return (Stored(earlier.Answer.Picks, earlier.Answer.Revision, earlier.Answer.ElapsedMs), false);
        }
        // A left join, not a nested select: SQLite has no APPLY.
        var found = await (
                from s in db.Slides.AsNoTracking()
                where s.Id == open.SlideId
                from mine in db.PollAnswers.Where(a => a.RoundId == asked && a.GuestId == guestId).DefaultIfEmpty()
                select new
                {
                    s.DeckId,
                    s.Position,
                    s.SlotsJson,
                    Named = db.QuizPlayers.Any(p => p.SessionId == sessionId && p.GuestId == guestId),
                    Mine = mine,
                })
            .SingleAsync();
        if (found.Mine is { } stored)
        {
            Name(found.Named, sessionId, guestId, open.Question);
            return (Stored(stored.Picks, stored.Revision, stored.ElapsedMs), false);
        }
        if (request.Picks is not { } picks)
        {
            return (new AnswerResult.Invalid(AnswerBody.PICKS_REQUIRED), false);
        }
        if (picks.Count != 1)
        {
            return (new AnswerResult.Invalid(PICK_EXACTLY_ONE), false);
        }
        var optionCount = QuizOptionCountOf(found.SlotsJson, open.Question!.Value);
        if (picks[0] < 0 || picks[0] >= optionCount)
        {
            return (new AnswerResult.Invalid($"picks: unknown option {picks[0]}"), false);
        }
        var target = new PollRoundRef(found.DeckId, PollKind.Quiz, found.Position + 1, open.SlideId, sessionId.ToString(), open.Id.ToString(), optionCount);
        var outcome = await writer.ReplaceAsync(target, guestId, picks, expectedRevision: 0, arrived: arrived);
        if (outcome is not RoundWrite.Written written)
        {
            return (null, outcome is RoundWrite.Late);
        }
        Name(found.Named, sessionId, guestId, open.Question);
        return (Stored(written.Picks, written.Revision, written.ElapsedMs), false);
    }

    private static AnswerResult.Accepted Stored(IReadOnlyList<int> picks, int revision, int? elapsedMs)
        => new(picks, revision, ElapsedMs: elapsedMs);

    // Asks for a name for a guest whose answer is stored, when they have none. It doesn't wait.
    private void Name(bool named, Guid sessionId, string guestId, int? question)
    {
        if (!named)
        {
            naming.Ask(sessionId, guestId, question);
        }
    }

    // The question's number of options, or the most there can be when the slots no longer read: they can break while a
    // round runs, and the round still takes its answers.
    private static int QuizOptionCountOf(string slotsJson, int question)
    {
        try
        {
            var questions = QuizContent.Of(slotsJson).Questions;
            return question <= questions.Count ? questions[question - 1].Options.Count : QUIZ_MAX_OPTIONS;
        }
        catch (Exception e) when (e is KeyNotFoundException or InvalidOperationException)
        {
            return QUIZ_MAX_OPTIONS;
        }
    }

    private async Task<AnswerResult> StaleAsync(GuestSeat seat, string code, string guestId, string? language, bool late = false)
        => new AnswerResult.Stale(await views.ViewAsync(seat, code, guestId, language), late);

    // Whether the round the guest answered, open or not, had run out of time when the request arrived.
    private async Task<bool> RanOutAsync(Guid sessionId, string? roundId, DateTimeOffset? arrived)
    {
        if (arrived is not { } at)
        {
            return false;
        }
        var sent = await SentRoundAsync(sessionId, roundId);
        return sent is not null && AnswerWriter.RanOut(sent.ClosesAt, sent.ClosedAt, at);
    }

    // The session's slide, quiz or quick poll round the guest named, open or not, or null.
    private async Task<SentRound?> SentRoundAsync(Guid sessionId, string? roundId)
        => Guid.TryParse(roundId, out var asked)
            ? await db.PollRounds.AsNoTracking()
                .Where(r => r.Id == asked && r.SessionId == sessionId && r.Kind != PollKind.Qa)
                .Select(r => new SentRound(r.Kind, r.OpenedAt, r.ClosedAt, r.ClosesAt))
                .SingleOrDefaultAsync()
            : null;

    // The question an open round asks, and the slide number its changes are published under.
    private sealed record RoundContent(string DeckId, PollKind Kind, int Slide, string Layout, string SlotsJson);

    private sealed record SentRound(PollKind Kind, DateTimeOffset? OpenedAt, DateTimeOffset? ClosedAt, DateTimeOffset? ClosesAt);

    // A poll's option count, from its options slot (V1).
    private static int OptionCountOf(string slotsJson)
    {
        using var slots = JsonDocument.Parse(slotsJson);
        return slots.RootElement.GetProperty(OPTIONS_SLOT).GetArrayLength();
    }
}
