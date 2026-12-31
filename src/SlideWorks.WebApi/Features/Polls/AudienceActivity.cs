using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Contracts;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.QuickPolls;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Realtime;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.Polls;

// The only place a PollActivity is built (V3, V5): from the deck's live audience session, the presenter's slide in SW-4's
// presentation state (past the end of the deck, the last slide, as the feed shows it), and the poll's rounds on that slide
// in the session. Null outside phase live, with no presentation, and on a slide that is not a poll. A quiz slide's activity is IQuizViews' (SW-11 C10), and after it a quick poll asked on the slide is IQuickPollActivity's (SW-619 C4). The phase follows the presenter's view (PollReader): the unclosed round's (draft or
// open), else closed when the last round opened is still current (PollReader.IsCurrent, SW-10 C4), else draft. In draft, Round is null and Number is the number the round will
// get. A closed round shows the option texts from its Final. Correct, and a guess's real number (Answer, SW-10
// C6), are the settings only once the answer is shown.
// RoomSeesCounts is PollVisibility's. A question adds Ask, its labels in the reader's language as its texts are. It never carries counts, Opens or Privacy.
//
// The feed calls it under its per-deck gate on every compose, so it only reads, with indexed reads, and never publishes.
// Per request, because it uses the database.
[RegisterPerRequest(For = typeof(IAudienceActivity))]
public class AudienceActivity(AppDbContext db, IAudienceSessions sessions, IPresentations presentations, PollReader reader, GuestSlideLanguage languages, IDeckTranslations deckTranslations, ClosedRounds closedRounds, TimeProvider clock, IQuizViews quizzes, IQuickPollActivity quickPolls) : IAudienceActivity
{
    public async Task<PollActivity?> ForDeckAsync(string deckId, string? language)
        => await sessions.ForDeckAsync(deckId) is { Phase: AudiencePhase.Live, SessionId: { } session }
            ? await BuildAsync(deckId, Guid.Parse(session), language)
            : null;

    public async Task<PollActivity?> ForCodeAsync(string code, string? language)
        => await sessions.FindAsync(code) is { Phase: AudiencePhase.Live, SessionId: { } session } found
            ? await BuildAsync(found.DeckId, Guid.Parse(session), language)
            : null;

    public Task<PollActivity?> ForSessionAsync(string deckId, Guid sessionId, string? language) => BuildAsync(deckId, sessionId, language);

    private async Task<PollActivity?> BuildAsync(string deckId, Guid session, string? language)
    {
        if (await presentations.GetAsync(deckId) is not { } presentation || await ShownAsync(deckId, presentation.Slide) is not { } shown)
        {
            return null;
        }
        if (await reader.SlideAsync(deckId, shown) is not { } found)
        {
            // A quiz has its own activity (SW-11 C10); after it, a quick poll asked on the slide. Null for every other slide.
            return await quizzes.ActivityAsync(deckId, session, shown, language) ?? await quickPolls.ActivityAsync(deckId, session, shown);
        }
        var (slide, settings) = found;
        var translationSettings = await deckTranslations.ForDeckAsync(deckId);
        var merged = (await languages.MergeAsync(slide, language, translationSettings)).Slots.GetRawText();
        var (question, options) = PollReader.ContentOf(slide.Layout, merged);
        var ask = PollReader.AskOf(slide.Layout, merged);
        var type = QuestionTypes.Find(slide.Layout);
        var rounds = await reader.RoundStatesAsync(slide.Id, session);

        if (rounds.SingleOrDefault(r => r.ClosedAt == null) is { } unclosed)
        {
            return unclosed.OpenedAt == null
                ? Draft(unclosed.Number, question, options, settings, ask, type)
                : Activity(unclosed, PollPhase.Open, question, options, settings, answerShown: false, ask, type) with { Clock = RoundClocks.Of(unclosed.ClosesAt, unclosed.LimitMs, clock.GetUtcNow()) };
        }
        if (rounds.LastOrDefault(r => r.OpenedAt != null) is { ClosedAt: { } closedAt } last)
        {
            // Null when the round was reopened after it was read just above: read the slide again.
            if (await closedRounds.ReadAsync(last.Id, closedAt) is not { } facts)
            {
                return await BuildAsync(deckId, session, language);
            }
            if (PollReader.IsCurrent(last.Shape, facts.Options, slide.Layout, slide.SlotsJson))
            {
                return Activity(last, PollPhase.Closed, question, await languages.SnapshotOptionsAsync(slide, language, facts.Options, translationSettings), settings, answerShown: last.AnswerShownAt != null, ask, type);
            }
        }
        return Draft(rounds.Count == 0 ? 1 : rounds[^1].Number + 1, question, options, settings, ask, type);
    }

    // The slide the guests see for the presenter's position: past the end of the deck (slides removed while live) it is the
    // last slide. This mirrors AudienceFeed.Project's rule (Realtime/AudienceFeed.cs, "Math.Clamp(presentation.Slide, 1,
    // slides.Count)"), which is private there, so the card always matches the slide on the phone. Null for an empty deck.
    private async Task<int?> ShownAsync(string deckId, int slide)
    {
        var count = await db.Slides.AsNoTracking().CountAsync(s => s.DeckId == deckId && s.DeletedAt == null);
        return count == 0 ? null : Math.Clamp(slide, 1, count);
    }

    private static PollActivity Draft(int number, string question, IReadOnlyList<string> options, PollSettings settings, QuestionAsk? ask, IQuestionType? type)
        => new(null, number, PollPhase.Draft, question, options, settings.Pick, settings.Max, settings.Results,
            PollVisibility.RoomSees(settings.Results, revealed: false, closed: false), null, settings.Answers, ask, type);

    private static PollActivity Activity(RoundState round, PollPhase phase, string question, IReadOnlyList<string> options, PollSettings settings, bool answerShown, QuestionAsk? ask, IQuestionType? type)
        => new(round.Id.ToString(), round.Number, phase, question, options, settings.Pick, settings.Max, settings.Results,
            PollVisibility.RoomSees(settings.Results, round.RevealedAt != null, closed: phase == PollPhase.Closed), answerShown ? settings.Correct : null, settings.Answers, ask, type,
            answerShown ? settings.Answer : null);
}
