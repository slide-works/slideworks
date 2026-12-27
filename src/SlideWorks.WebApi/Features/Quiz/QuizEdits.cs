using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.Core.Slides;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;

namespace SlideWorks.WebApi.Features.Quiz;

// What a slide write must keep true of a quiz (C6), and where its settings are stored: the Quiz column of the slide's Poll
// row, never its slots. While a round of the quiz is scheduled or open in the deck's live session nothing on the slide can
// change; once a round of it has opened, an edit may only reword, leaving every question and option in its place. Every check throws before the caller writes anything and
// runs under poll:<id>, which every write of a round holds, after the caller's deck:<id>. Per request, because it uses the
// database.
[RegisterPerRequest]
public class QuizEdits(AppDbContext db, PollReader reader, PollRows rows, QuizRoundRows quizRounds)
{
    // Stores a quiz slide's settings inside the caller's transaction. Does nothing for a slide that isn't a quiz (null).
    public async Task StoreAsync(Guid slideId, string deckId, QuizSettings? settings)
    {
        if (settings is null)
        {
            return;
        }

        await rows.EnsureAsync(slideId, deckId);
        var poll = await db.Polls.SingleAsync(p => p.SlideId == slideId);
        poll.Quiz = settings.ToJson();
        await db.SaveChangesAsync();
    }

    // delete_slide: refused while a question of the slide's quiz is scheduled or open.
    public async Task RequireNotRunningAsync(string deckId, Slide slide)
    {
        if (slide.Layout != QuizContent.LAYOUT)
        {
            return;
        }

        await db.LockAsync(Polls.Polls.DeckLock(deckId));
        if (await reader.LiveSessionAsync(deckId) is { } session)
        {
            await RefuseRunningAsync(session, slide.Id, "the slide can't be deleted");
        }
    }

    // update_slide's quiz object and new layout and slots against the slide as it is, which has not been changed yet. Null
    // when the slide neither is nor becomes a quiz. A slide with no settings (a template's own layout of the name) counts as
    // a new quiz, so the correct answers are required.
    public async Task<QuizSlideEdit?> CheckSlideEditAsync(string deckId, Slide slide, string newLayout, JsonElement newSlots, JsonElement? quiz)
    {
        var was = slide.Layout == QuizContent.LAYOUT;
        var becomes = newLayout == QuizContent.LAYOUT;
        if (!becomes && QuizDrafts.Given(quiz))
        {
            throw new BadRequestException(QuizDrafts.ONLY_ON_A_QUIZ);
        }

        if (!was && !becomes)
        {
            return null;
        }

        await db.LockAsync(Polls.Polls.DeckLock(deckId));
        var live = await reader.LiveSessionAsync(deckId);
        var played = false;
        if (live is { } session)
        {
            await RefuseRunningAsync(session, slide.Id, "nothing on the slide can change");
            played = await db.PollRounds.AnyAsync(r => r.SlideId == slide.Id && r.SessionId == session && r.Kind == PollKind.Quiz && r.OpenedAt != null);
        }

        var stored = was ? await db.Polls.AsNoTracking().Where(p => p.SlideId == slide.Id).Select(p => p.Quiz).SingleOrDefaultAsync() : null;
        var current = stored is null ? null : QuizSettings.Read(stored);
        if (!becomes)
        {
            if (played && current is not null)
            {
                throw Played("the layout");
            }

            return new QuizSlideEdit(null, Leaves: true, Announce: live is not null);
        }

        var slots = SlideJson.ForStorage(newSlots);
        var content = QuizContent.Of(slots);
        var errors = new SlotValidation();
        var given = QuizDrafts.Read(quiz, errors);
        // A slide without settings was never this quiz, so it has no old questions to keep.
        var old = current is null ? null : QuizContent.Of(slide.SlotsJson);
        if (played && old is not null)
        {
            RefuseMoreThanRewording(old, content, current!.Scoring, given.Scoring ?? current.Scoring);
        }

        var settings = QuizDrafts.Merge(current, given, content, old is not null && QuestionsChanged(old, content), errors);
        var changed = !was || slots != slide.SlotsJson || settings.ToJson() != current?.ToJson();
        return new QuizSlideEdit(settings, Leaves: false, Announce: changed && live is not null);
    }

    // After the slide is saved, inside its transaction. Returns true when a corrected answer moved points (D15).
    public async Task<bool> ApplyAsync(string deckId, Guid slideId, QuizSlideEdit edit)
    {
        if (edit.Leaves)
        {
            if (await db.Polls.SingleOrDefaultAsync(p => p.SlideId == slideId) is { } poll)
            {
                poll.Quiz = null;
                await db.SaveChangesAsync();
            }

            return false;
        }

        await StoreAsync(slideId, deckId, edit.Settings);
        return await reader.LiveSessionAsync(deckId) is { } session && await CorrectAsync(slideId, session, edit.Settings!.Correct);
    }

    // Writes the correct answers to the current run's counting rounds, each question's last opened one, and raises the run's
    // Revision, so its standings are worked out again (C5, C6). No question is running here: CheckSlideEditAsync refused that.
    // Earlier rounds are history and keep what they were played with.
    private async Task<bool> CorrectAsync(Guid slideId, Guid session, IReadOnlyList<int> correct)
    {
        var run = await db.QuizRuns.AsNoTracking().Where(r => r.SlideId == slideId && r.SessionId == session)
            .OrderByDescending(r => r.Number).FirstOrDefaultAsync();
        if (run is null)
        {
            return false;
        }

        var opened = await db.PollRounds.Where(r => r.QuizRunId == run.Id && r.OpenedAt != null).ToListAsync();
        var wrong = opened.GroupBy(r => r.Question!.Value)
            .Select(question => question.OrderByDescending(r => r.Number).First())
            .Where(round => round.ClosedAt != null && round.Question <= correct.Count && round.Correct != correct[round.Question.Value - 1])
            .ToList();
        if (wrong.Count == 0)
        {
            return false;
        }

        foreach (var round in wrong)
        {
            round.Correct = correct[round.Question!.Value - 1];
        }

        await db.SaveChangesAsync();
        // In the database, because names raise it under no deck lock.
        await db.QuizRuns.Where(r => r.Id == run.Id).ExecuteUpdateAsync(set => set.SetProperty(r => r.Revision, r => r.Revision + 1));
        return true;
    }

    private async Task RefuseRunningAsync(Guid session, Guid slideId, string what)
    {
        if (await quizRounds.UnclosedAsync(session) is { } round && round.SlideId == slideId)
        {
            throw new ConflictException(
                $"{PollEdits.POLL_OPEN}: the quiz is being played, so {what} while question {round.Question} is on; try again when the presenter has closed it; set_notes and move_slide still work");
        }
    }

    private static void RefuseMoreThanRewording(QuizContent was, QuizContent now, QuizScoringMode scoring, QuizScoringMode newScoring)
    {
        if (now.Questions.Count != was.Questions.Count)
        {
            throw Played($"the number of questions (it has {was.Questions.Count})");
        }

        RefuseANewOrder(was, now);
        for (var index = 0; index < was.Questions.Count; index++)
        {
            var (before, after) = (was.Questions[index], now.Questions[index]);
            var at = $"quiz.questions[{index}]";
            if (after.Kind != before.Kind)
            {
                throw Played($"the kind of {at}");
            }

            if (after.Options.Count != before.Options.Count)
            {
                throw Played($"the number of options of {at} (it has {before.Options.Count})");
            }

            if (after.Leaderboard != before.Leaderboard)
            {
                throw Played($"the leaderboard of {at}");
            }
        }

        if (newScoring != scoring)
        {
            throw Played("quiz.scoring");
        }
    }

    // Answers are stored by question and option position, so neither can take a place another had, by the rule polls use
    // (TextPlaces). A question is compared with its options, since two may share a text, and by its text alone when no
    // other question has it, so that rewording an option doesn't hide a move.
    private static void RefuseANewOrder(QuizContent was, QuizContent now)
    {
        var texts = was.Questions.Select(q => q.Question).ToList();
        var shared = texts.GroupBy(t => t.Trim(), StringComparer.OrdinalIgnoreCase).Where(g => g.Count() > 1)
            .Select(g => g.Key).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var own = now.Questions.Select((q, index) => shared.Contains(q.Question.Trim()) ? texts[index] : q.Question).ToList();
        if ((TextPlaces.FirstMoved(was.Questions.Select(Whole).ToList(), now.Questions.Select(Whole).ToList())
            ?? TextPlaces.FirstMoved(texts, own)) is var (question, from))
        {
            throw Played($"the order of the questions (quiz.questions[{question}] now holds what quiz.questions[{from}] had)");
        }

        for (var index = 0; index < was.Questions.Count; index++)
        {
            if (TextPlaces.FirstMoved(was.Questions[index].Options, now.Questions[index].Options) is var (option, taken))
            {
                throw Played($"the order of the options of quiz.questions[{index}] (options[{option}] now holds what options[{taken}] had)");
            }
        }
    }

    private static string Whole(QuizQuestion question)
        => string.Join('\u001f', question.Options.Prepend(question.Question).Select(text => text.Trim()));

    private static ConflictException Played(string what)
        => new($"{PollEdits.POLL_OPEN}: the quiz is being played, so {what} can't change; you can still reword, and change quiz.correct, quiz.limit and quiz.opens");

    // The text, kind, options or order of the questions: what the correct answers go by.
    private static bool QuestionsChanged(QuizContent was, QuizContent now)
        => was.Questions.Count != now.Questions.Count
            || was.Questions.Zip(now.Questions).Any(pair => pair.First.Question != pair.Second.Question
                || pair.First.Kind != pair.Second.Kind
                || !pair.First.Options.SequenceEqual(pair.Second.Options, StringComparer.Ordinal));
}
