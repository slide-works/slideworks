using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Polls;

// get_poll_results (V9): the poll's question and current options, and for each audience session that ran a round of it, the
// rounds that were opened, oldest first. Each round carries the option texts its counts belong to: a closed round's from its
// Final snapshot (so a later reword, reorder or shrink of the slide never relabels it), an open round's the slide's current
// options with its live tally, padded as the tally pads after an option was added. Counts has as many entries as the round's
// Options. A question (SW-10 C10) gives its texts as Options, with no Counts and its Type and Results; a closed round keeps
// those of the type it ran as, whatever the slide is now. A question's Settings are read from the round's Shape, and its
// Results are those for an agent (QuestionResults.ForAgent). Open says the round is still open, so its numbers are live. A
// draft and a discarded draft are not listed. rate is answered over joined, not rounded, capped at 1 (guests who leave after
// answering can leave more answers than joined; answered and joined stay raw), 0 when nobody had joined (joined is the
// roster's count when the round closed, or now for an open round). Totals only: no answer row is read, so who picked what
// never leaves the database (D5), and neither does the correct answer or a guess's real number, which are not in the view.
// The slide's kept quick polls go with its answer, and are all of it on a slide with no poll of its own; without a slide the
// answer is the deck's (SW-619 C10). Needs edit access (404 "Deck not found" otherwise). A quiz slide goes to
// QuizAgentResultsReader (SW-11 C14). Per request. Not named PollResults: that is the results setting's enum, in
// SlideWorks.Core.
[RegisterPerRequest]
public class PollResultsReader(AppDbContext db, PollReader reader, PollResultsRounds results, IDeckAccess access, ICurrentActor actor,
    IQuizSlides quizzes, QuizAgentResultsReader quizResults, QuickPollResults quickPolls)
{
    // A PollResultsView, or QuizAgentResults on a quiz slide. Without a slide, the deck's DeckQuickPolls.
    public async Task<object> ReadAsync(string deckId, int? slide)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        if (slide is not { } number)
        {
            return new DeckQuickPolls(await quickPolls.ReadAsync(deckId, askedOn: null));
        }
        var count = await db.Slides.CountAsync(s => s.DeckId == deckId && s.DeletedAt == null);
        if (number < 1 || number > count)
        {
            throw new BadRequestException(count == 0 ? "slide: the deck has no slides" : $"slide: must be between 1 and {count}");
        }
        // A delete since the count can leave nothing at that number.
        var slideId = await db.Slides.Where(s => s.DeckId == deckId && s.DeletedAt == null && s.Position == number - 1).Select(s => (Guid?)s.Id).SingleOrDefaultAsync()
            ?? throw new BadRequestException($"slide: slide {number} is not a poll");
        var asked = await quickPolls.ReadAsync(deckId, slideId);
        // Null leaves quickPolls off the answer.
        var onSlide = asked.Count == 0 ? null : asked;
        if (await quizzes.FindAsync(deckId, number) is { } quiz)
        {
            return await quizResults.ReadAsync(deckId, quiz) with { QuickPolls = onSlide };
        }
        if (await reader.SlideAsync(deckId, number) is not var (row, _))
        {
            return onSlide == null
                ? throw new BadRequestException($"slide: slide {number} is not a poll")
                : new PollResultsView("", [], [], onSlide);
        }
        var (question, options) = PollReader.ContentOf(row.Layout, row.SlotsJson);

        var rounds = await db.PollRounds.AsNoTracking()
            .Where(r => r.SlideId == row.Id && r.Kind == PollKind.Slide && r.OpenedAt != null)
            .ToListAsync();
        var sessionIds = rounds.Select(r => r.SessionId).Distinct().ToList();
        var starts = await db.AudienceSessions.AsNoTracking().Where(s => sessionIds.Contains(s.Id)).Select(s => new { s.Id, s.StartedAt }).ToListAsync();
        var sessions = new List<PollResultsSession>();
        foreach (var session in starts.OrderBy(s => s.StartedAt))
        {
            var listed = new List<PollResultsRound>();
            foreach (var round in rounds.Where(r => r.SessionId == session.Id).OrderBy(r => r.Number))
            {
                listed.Add(await results.OfAsync(round, row.Layout, row.SlotsJson, options));
            }
            sessions.Add(new PollResultsSession(session.StartedAt, listed));
        }
        return new PollResultsView(question, options, sessions, onSlide);
    }
}
