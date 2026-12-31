using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.Core.OpenResponses;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quick;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.OpenResponses.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Infrastructure.Database;
using PollWrites = SlideWorks.WebApi.Features.Polls.Polls;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Tests.Support;

// Writes quick poll rows straight to the database, for tests only (SW-619 C1), so a server task can test against a quick
// poll without another task's code: the quick poll with its poll, its rounds, and its dismissed and saved states. Guests'
// answers to a round are PollRowSeed's (AnswerAsync for a choice, ValuesAsync for a rating or a number). A round is closed
// by the app's own RoundClosing. A word cloud or short text has an open-response record instead of a poll, with its own
// rounds and entries. Stamps come from the app's clock. Nothing is published.
public sealed class QuickPollSeed(IServiceProvider services)
{
    // A current quick poll with no round yet, asked on the deck's live slide at that 1-based number.
    public async Task<QuickPoll> QuickPollAsync(
        string deckId,
        Guid sessionId,
        int slide,
        QuickPreset preset = QuickPreset.YesNo,
        string? question = null,
        IReadOnlyList<string>? options = null,
        int? lowest = null,
        int? highest = null,
        bool hideResults = false)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var content = QuickPresets.Of(preset, question, options, lowest, highest);
        var slideId = await db.Slides.Where(s => s.DeckId == deckId && s.DeletedAt == null && s.Position == slide - 1).Select(s => s.Id).SingleAsync();
        var open = preset is QuickPreset.Cloud or QuickPreset.Text;
        var results = hideResults ? PollResults.AfterClose : content.Results;
        var poll = open ? null : new Poll
        {
            Id = Guid.NewGuid(),
            Kind = PollKind.Quick,
            DeckId = deckId,
            Pick = PollPick.One,
            Results = results,
            Opens = PollOpens.Manual,
            Privacy = PollPrivacy.Private,
        };
        var quick = new QuickPoll
        {
            Id = Guid.NewGuid(),
            PollId = poll?.Id,
            DeckId = deckId,
            SessionId = sessionId,
            AskedOnSlideId = slideId,
            AskedOnNumber = slide,
            Preset = preset,
            Layout = content.Layout,
            SlotsJson = content.SlotsJson,
            Typed = content.Typed,
            StartedAt = Now(scope),
        };
        db.Add(quick);
        if (poll is not null)
        {
            db.Add(poll);
        }
        else
        {
            var kind = preset == QuickPreset.Cloud ? OpenResponseKind.WordCloud : OpenResponseKind.OpenText;
            db.Add(new OpenResponse { Id = Guid.NewGuid(), DeckId = deckId, QuickPollId = quick.Id, Kind = kind });
        }
        await db.SaveChangesAsync();
        return quick;
    }

    // The quick poll's next round, open. The one before it must be closed.
    public async Task<PollRound> RoundAsync(Guid quickId, bool revealed = false)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var quick = await db.QuickPolls.AsNoTracking().SingleAsync(q => q.Id == quickId);
        var pollId = quick.PollId ?? throw new InvalidOperationException($"Quick poll {quickId} has no poll.");
        var numbers = await db.PollRounds.Where(r => r.PollId == pollId).Select(r => r.Number).ToListAsync();
        var now = Now(scope);
        var round = new PollRound
        {
            Id = Guid.NewGuid(),
            PollId = pollId,
            Kind = PollKind.Quick,
            SessionId = quick.SessionId,
            Number = numbers.Count == 0 ? 1 : numbers.Max() + 1,
            OpenedAt = now,
            RevealedAt = revealed ? now : null,
            Shape = PollReader.ShapeOf(quick.Layout, quick.SlotsJson),
        };
        db.PollRounds.Add(round);
        await db.SaveChangesAsync();
        return round;
    }

    // Closes the round after its answers. JoinedAtClose is the roster's count, unless one is given.
    public async Task<PollRound> CloseAsync(Guid roundId, int? joinedAtClose = null)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync();
        var round = await db.PollRounds.SingleAsync(r => r.Id == roundId);
        var quick = await db.QuickPolls.AsNoTracking().SingleAsync(q => q.PollId == round.PollId);
        await db.LockAsync(PollWrites.DeckLock(quick.DeckId));
        await scope.ServiceProvider.GetRequiredService<RoundClosing>().CloseAsync(round, quick.Layout, quick.SlotsJson);
        round.JoinedAtClose = joinedAtClose ?? round.JoinedAtClose;
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return round;
    }

    // The next round of a quick word cloud or short text, open. The one before it must be closed.
    public async Task<OpenRound> OpenRoundAsync(Guid quickId)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var quick = await db.QuickPolls.AsNoTracking().SingleAsync(q => q.Id == quickId);
        var responseId = await db.OpenResponses.Where(r => r.QuickPollId == quickId).Select(r => r.Id).SingleAsync();
        var numbers = await db.OpenRounds.Where(r => r.OpenResponseId == responseId).Select(r => r.Number).ToListAsync();
        var round = new OpenRound
        {
            Id = Guid.NewGuid(),
            OpenResponseId = responseId,
            SessionId = quick.SessionId,
            Number = numbers.Count == 0 ? 1 : numbers.Max() + 1,
            OpenedAt = Now(scope),
        };
        db.OpenRounds.Add(round);
        await db.SaveChangesAsync();
        return round;
    }

    // One word or answer a guest sent in an open round. position is the word's place in the guest's send.
    public async Task<OpenEntry> EntryAsync(Guid roundId, string guestId, string text, bool hidden = false, int position = 0)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var last = await db.OpenEntries.Where(e => e.RoundId == roundId).MaxAsync(e => (long?)e.Arrival);
        var entry = new OpenEntry
        {
            Id = Guid.NewGuid(),
            RoundId = roundId,
            GuestId = guestId,
            Position = position,
            Text = text,
            TextKey = OpenTextRules.KeyOf(text),
            HiddenAt = hidden ? Now(scope) : null,
            Arrival = (last ?? 0) + 1,
        };
        db.OpenEntries.Add(entry);
        await db.SaveChangesAsync();
        return entry;
    }

    // JoinedAtClose is the roster's count, as a real close stores it.
    public async Task CloseOpenRoundAsync(Guid roundId)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var round = await db.OpenRounds.SingleAsync(r => r.Id == roundId);
        round.ClosedAt = Now(scope);
        round.JoinedAtClose = await scope.ServiceProvider.GetRequiredService<IAudienceRoster>().CountAsync(round.SessionId.ToString());
        round.Revision++;
        await db.SaveChangesAsync();
    }

    // Dismisses the quick poll. Its open round is left open: close it first where that matters.
    public Task DismissAsync(Guid quickId) => ChangeAsync(quickId, (quick, now) => quick.DismissedAt = now);

    // A save that waits for the talk to end.
    public Task RequestSaveAsync(Guid quickId, string? question = null) => ChangeAsync(quickId, (quick, now) =>
    {
        quick.SaveRequestedAt = now;
        quick.SaveQuestion = question;
    });

    // Saved as this slide, which must exist.
    public Task SavedAsync(Guid quickId, Guid slideId) => ChangeAsync(quickId, (quick, _) => quick.SavedSlideId = slideId);

    private async Task ChangeAsync(Guid quickId, Action<QuickPoll, DateTimeOffset> change)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        change(await db.QuickPolls.SingleAsync(q => q.Id == quickId), Now(scope));
        await db.SaveChangesAsync();
    }

    private static DateTimeOffset Now(AsyncServiceScope scope) => scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow();
}
