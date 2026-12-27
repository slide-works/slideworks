using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Polls;

// get_poll_results (V9): the poll's question and current options, and for each audience session that ran a round of it, the
// rounds that were opened, oldest first. Each round carries the option texts its counts belong to: a closed round's from its
// Final snapshot (so a later reword, reorder or shrink of the slide never relabels it), an open round's the slide's current
// options with its live tally, padded as the tally pads after an option was added. Counts has as many entries as the round's
// Options. A question (SW-10 C10) gives its texts as Options, with no Counts and its Type and Results; a closed round keeps
// those of the type it ran as, whatever the slide is now. A question's Settings are read from the round's Shape, and its
// Results are those for an agent (QuestionResults.ForAgent). Open says the round is still open, so its numbers are live. A draft and a discarded draft are not listed. rate is answered over joined, not rounded, capped at 1 (guests who
// leave after answering can leave more answers than joined; answered and joined stay raw), 0 when nobody had
// joined (joined is the roster's count when the round closed, or now for an open round). Totals only: no answer row is read,
// so who picked what never leaves the database (D5), and neither does the correct answer or a guess's real number, which are
// not in the view. Needs
// edit access (404 "Deck not found" otherwise). A quiz slide goes to QuizAgentResultsReader (SW-11 C14). Per request. Not named PollResults: that is the results setting's enum, in
// SlideWorks.Core.
[RegisterPerRequest]
public class PollResultsReader(AppDbContext db, PollReader reader, IPollTallies tallies, IAudienceRoster roster, IDeckAccess access, ICurrentActor actor,
    IQuizSlides quizzes, QuizAgentResultsReader quizResults)
{
    // A PollResultsView, or QuizAgentResults on a quiz slide.
    public async Task<object> ReadAsync(string deckId, int slide)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        var count = await db.Slides.CountAsync(s => s.DeckId == deckId && s.DeletedAt == null);
        if (slide < 1 || slide > count)
        {
            throw new BadRequestException(count == 0 ? "slide: the deck has no slides" : $"slide: must be between 1 and {count}");
        }
        if (await quizzes.FindAsync(deckId, slide) is { } quiz)
        {
            return await quizResults.ReadAsync(deckId, quiz);
        }
        var (row, _) = await reader.SlideAsync(deckId, slide) ?? throw new BadRequestException($"slide: slide {slide} is not a poll");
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
                listed.Add(round.ClosedAt != null ? ClosedRound(round) : await OpenRoundAsync(round, row.Layout, row.SlotsJson, options));
            }
            sessions.Add(new PollResultsSession(session.StartedAt, listed));
        }
        return new PollResultsView(question, options, sessions);
    }

    private static PollResultsRound ClosedRound(PollRound round)
    {
        var final = round.Final!;
        var joined = round.JoinedAtClose ?? 0;
        // A question's Shape starts with its layout, which is its type (C1).
        var type = final.Results == null ? null : round.Shape?.Split(':')[0];
        var settings = type == null ? null : SettingsOf(round, QuestionTypes.Find(type));
        return new PollResultsRound(round.Number, false, final.Options, final.Answered, joined, Rate(final.Answered, joined), final.Counts, type, settings, final.Results?.ForAgent());
    }

    private async Task<PollResultsRound> OpenRoundAsync(PollRound round, string layout, string slotsJson, IReadOnlyList<string> options)
    {
        var joined = await roster.CountAsync(round.SessionId.ToString());
        if (QuestionTypes.Find(layout) is { } type)
        {
            var question = await tallies.ReadQuestionAsync(round.Id.ToString(), type, PollReader.AskOf(layout, slotsJson)!, options.Count, withDots: true);
            return new PollResultsRound(round.Number, true, options, question.Answered, joined, Rate(question.Answered, joined), [], layout, SettingsOf(round, type), question.Results.ForAgent());
        }
        var tally = await tallies.ReadAsync(round.Id.ToString(), options.Count);
        return new PollResultsRound(round.Number, true, options, tally.Answered, joined, Rate(tally.Answered, joined), tally.Counts);
    }

    private static QuestionRoundSettings? SettingsOf(PollRound round, IQuestionType? type)
        => round.Shape == null ? null : type?.Settings(round.Shape);

    // Capped at 1: guests who answered and then left leave more answers than joined, and the raw numbers stay as they are.
    private static double Rate(int answered, int joined) => joined == 0 ? 0 : Math.Min(1, (double)answered / joined);
}
