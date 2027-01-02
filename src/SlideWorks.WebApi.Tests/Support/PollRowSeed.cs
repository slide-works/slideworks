using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;

namespace SlideWorks.WebApi.Tests.Support;

// Writes poll rows straight to the database, for tests only: a poll's settings, a round in any phase, a Q&A round and its
// options (SW-9 Q2), and guests' answers. It lets a server task test against rounds and answers without another task's
// code. It is the one place a test writes poll rows, and the one exception to seeding through the API; everything else
// comes from PollSeed. Stamps come from the app's clock. A closed round's Final is counted from its answer rows, as
// closing a round does (V4); a question's (SW-10) with the shape its slide has when the round opens,
// and on closing the results its type counts.
public sealed class PollRowSeed(IServiceProvider services)
{
    // Replaces the slide's settings (the row PollSeed's poll slide already has).
    public async Task SettingsAsync(Guid slideId, PollSettings settings)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var poll = await db.Polls.SingleAsync(p => p.SlideId == slideId);
        var next = Poll.From(slideId, poll.DeckId, settings);
        next.Id = poll.Id;
        db.Entry(poll).CurrentValues.SetValues(next);
        await db.SaveChangesAsync();
    }

    // Makes the slide a question (SW-10) with these slots, whatever it was: for a test that needs one without the tools.
    public async Task LayoutAsync(Guid slideId, string layout, string slotsJson)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var slide = await db.Slides.SingleAsync(s => s.Id == slideId);
        slide.Layout = layout;
        slide.SlotsJson = slotsJson;
        await db.SaveChangesAsync();
    }

    // A draft or open round, revealed when asked. A closed round is an open one passed to CloseAsync after its answers.
    public async Task<PollRound> RoundAsync(Guid slideId, Guid sessionId, PollPhase phase = PollPhase.Open, int number = 1, bool revealed = false)
    {
        if (phase == PollPhase.Closed)
        {
            throw new ArgumentException("Seed an open round, its answers, then CloseAsync.", nameof(phase));
        }
        if (revealed && phase != PollPhase.Open)
        {
            throw new ArgumentException("Only an open round is revealed.", nameof(revealed));
        }
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = Now(scope);
        var slide = await db.Slides.AsNoTracking().SingleAsync(s => s.Id == slideId);
        var round = new PollRound
        {
            Id = Guid.NewGuid(),
            PollId = await SlidePollIdAsync(db, slideId),
            Kind = PollKind.Slide,
            SlideId = slideId,
            SessionId = sessionId,
            Number = number,
            OpenedAt = phase == PollPhase.Open ? now : null,
            RevealedAt = revealed ? now : null,
            Shape = phase == PollPhase.Open ? PollReader.ShapeOf(slide.Layout, slide.SlotsJson) : null,
        };
        db.PollRounds.Add(round);
        await db.SaveChangesAsync();
        return round;
    }

    // An open Q&A round (SW-9 Q2) in the session, numbered one after the deck's Q&A poll's last round in it. Makes the
    // deck's Q&A poll first when it has none, through Poll.ForQa, as the Q&A rounds service does.
    public async Task<PollRound> QaRoundAsync(string deckId, Guid sessionId)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var poll = await db.Polls.SingleOrDefaultAsync(p => p.DeckId == deckId && p.Kind == PollKind.Qa);
        if (poll == null)
        {
            poll = Poll.ForQa(deckId);
            db.Polls.Add(poll);
        }
        var numbers = await db.PollRounds.Where(r => r.PollId == poll.Id && r.SessionId == sessionId).Select(r => r.Number).ToListAsync();
        var round = new PollRound
        {
            Id = Guid.NewGuid(),
            PollId = poll.Id,
            Kind = PollKind.Qa,
            SlideId = null,
            SessionId = sessionId,
            Number = numbers.Count == 0 ? 1 : numbers.Max() + 1,
            OpenedAt = Now(scope),
        };
        db.PollRounds.Add(round);
        await db.SaveChangesAsync();
        return round;
    }

    // The next option of a Q&A round: a question's text at the next position (0-based).
    public async Task<PollOption> OptionAsync(Guid roundId, string text)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var option = new PollOption
        {
            RoundId = roundId,
            Position = await db.PollOptions.CountAsync(o => o.RoundId == roundId),
            Text = text,
            CreatedAt = Now(scope),
        };
        db.PollOptions.Add(option);
        await db.SaveChangesAsync();
        return option;
    }

    // A guest's answer: revision 1 the first time, one more on each replace.
    public async Task<PollAnswer> AnswerAsync(Guid roundId, string guestId, params int[] picks)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var sorted = picks.Order().ToArray();
        var answer = await db.PollAnswers.SingleOrDefaultAsync(a => a.RoundId == roundId && a.GuestId == guestId);
        if (answer == null)
        {
            answer = new PollAnswer { RoundId = roundId, GuestId = guestId, Picks = sorted, Revision = 1, UpdatedAt = Now(scope) };
            db.PollAnswers.Add(answer);
        }
        else
        {
            answer.Picks = sorted;
            answer.Revision++;
            answer.UpdatedAt = Now(scope);
        }
        await db.SaveChangesAsync();
        return answer;
    }

    // A guest's first answer to a text or word-cloud poll: its text, no picks.
    public async Task<PollAnswer> TextAsync(Guid roundId, string guestId, string text)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var answer = new PollAnswer { RoundId = roundId, GuestId = guestId, Picks = [], Text = text, Revision = 1, UpdatedAt = Now(scope) };
        db.PollAnswers.Add(answer);
        await db.SaveChangesAsync();
        return answer;
    }

    // A guest's answer to a question: its values in the order given, no picks.
    public async Task<PollAnswer> ValuesAsync(Guid roundId, string guestId, params int[] values)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var answer = await db.PollAnswers.SingleOrDefaultAsync(a => a.RoundId == roundId && a.GuestId == guestId);
        if (answer == null)
        {
            answer = new PollAnswer { RoundId = roundId, GuestId = guestId, Picks = [], Values = [.. values], Revision = 1, UpdatedAt = Now(scope) };
            db.PollAnswers.Add(answer);
        }
        else
        {
            answer.Values = [.. values];
            answer.Revision++;
            answer.UpdatedAt = Now(scope);
        }
        await db.SaveChangesAsync();
        return answer;
    }

    // Closes the round: ClosedAt, JoinedAtClose and Final (the slide's question and option texts now, the count per option,
    // how many answered, from the answer rows, and on a poll its form). With answerShown, the answer is shown too, and a
    // guess's real number is kept. With asBefore, Final is that of a round closed before it kept the question, the form and
    // the real number (SW-12 K3). It counts the rows and writes the close in
    // one write transaction (BEGIN IMMEDIATE), as Polls.CloseAsync does, so an answer that commits around it is either in
    // Final or refused as stale by the answer writer.
    public async Task<PollRound> CloseAsync(Guid roundId, int joinedAtClose, bool answerShown = false, bool asBefore = false)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();
        var round = await db.PollRounds.SingleAsync(r => r.Id == roundId);
        var now = Now(scope);
        var final = await FinalAsync(db, round);
        if (asBefore)
        {
            final = final with { Question = null, Form = null };
        }
        else if (answerShown && (await db.Polls.AsNoTracking().SingleAsync(p => p.Id == round.PollId)).Answer is { } real)
        {
            final = final with { Real = real };
        }
        round.Final = final;
        round.ClosedAt = now;
        round.JoinedAtClose = joinedAtClose;
        round.AnswerShownAt = answerShown ? now : null;
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return round;
    }

    // Opens a closed round again as reopening leaves it: no close and no Final, and the poll's time limit started again.
    public async Task ReopenAsync(Guid roundId)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var round = await db.PollRounds.SingleAsync(r => r.Id == roundId);
        round.ClosedAt = null;
        round.JoinedAtClose = null;
        round.AnswerShownAt = null;
        round.Final = null;
        var limit = await db.Polls.AsNoTracking().Where(p => p.Id == round.PollId).Select(p => p.LimitSeconds).SingleAsync();
        round.LimitMs = limit * 1000;
        round.ClosesAt = limit is { } seconds ? Now(scope).AddSeconds(seconds) : null;
        await db.SaveChangesAsync();
    }

    // Gives a round a time limit: limitMs in all, running out at closesAt.
    public async Task LimitAsync(Guid roundId, int limitMs, DateTimeOffset closesAt)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var round = await db.PollRounds.SingleAsync(r => r.Id == roundId);
        round.LimitMs = limitMs;
        round.ClosesAt = closesAt;
        await db.SaveChangesAsync();
    }

    // The slide's poll id. A slide that has never been a poll gets a settings row with the defaults first, so a round can
    // be seeded on any slide, as before SW-9 gave rounds a poll.
    private static async Task<Guid> SlidePollIdAsync(AppDbContext db, Guid slideId)
    {
        if (await db.Polls.Where(p => p.SlideId == slideId).Select(p => (Guid?)p.Id).SingleOrDefaultAsync() is { } id)
        {
            return id;
        }
        var deckId = await db.Slides.AsNoTracking().Where(s => s.Id == slideId).Select(s => s.DeckId).SingleAsync();
        var poll = Poll.From(slideId, deckId, PollSettings.Default);
        db.Polls.Add(poll);
        return poll.Id;
    }

    // The round's Final from its answer rows: a poll's or a Q&A round's counts, or a question's results.
    private static async Task<PollFinal> FinalAsync(AppDbContext db, PollRound round)
    {
        var answers = await db.PollAnswers.AsNoTracking().Where(a => a.RoundId == round.Id).Select(a => new { a.Picks, a.Values }).ToListAsync();
        if (round.Kind == PollKind.Qa)
        {
            var asked = await db.PollOptions.AsNoTracking().Where(o => o.RoundId == round.Id).OrderBy(o => o.Position).Select(o => o.Text).ToListAsync();
            return new PollFinal(asked, Counts(asked, answers.Select(a => a.Picks)), answers.Count);
        }
        var slide = await db.Slides.AsNoTracking().SingleAsync(s => s.Id == round.SlideId);
        var (question, texts) = PollReader.ContentOf(slide.Layout, slide.SlotsJson);
        if (QuestionTypes.Find(slide.Layout) is not { } type)
        {
            var form = await db.Polls.AsNoTracking().Where(p => p.Id == round.PollId).Select(p => p.Answers).SingleAsync();
            return new PollFinal(texts, Counts(texts, answers.Select(a => a.Picks)), answers.Count, Question: question, Form: form);
        }
        using var slots = JsonDocument.Parse(slide.SlotsJson);
        var values = answers.Select(a => a.Values).OfType<IReadOnlyList<int>>().ToList();
        return new PollFinal(texts, [], values.Count, type.Count(type.Ask(slots.RootElement), texts.Count, values), type.Guesses(values), question);
    }

    private static List<int> Counts(IReadOnlyList<string> options, IEnumerable<IReadOnlyList<int>> answers)
    {
        var picked = answers.ToList();
        return options.Select((_, position) => picked.Count(picks => picks.Contains(position))).ToList();
    }

    private static DateTimeOffset Now(AsyncServiceScope scope) => scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow();
}
