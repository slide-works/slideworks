using System.Text.Json;
using System.Text.Json.Nodes;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;

namespace SlideWorks.WebApi.Features.Polls;

// What an agent changes on a poll slide without a round (update_poll, add_poll_option). Both run through SlideEdits.EditAsync,
// so each takes the deck's next revision, records one activity entry under its tool's name and publishes DeckChanged, and both
// need edit access (404 "Deck not found" otherwise). Every check comes before any write, so a refused call changes nothing.
// - Settings: validated by PollSettingsRules, the one place, against the slide's option count. Refused with a conflict while a
//   round is open on the slide, except a change of the time limit alone, which counts from the next opening. A draft round or a closed one doesn't block it: a draft has no answers to break and no phone
//   has answered it, and a closed round keeps its Final. The phones and the presenter read the settings, so a change on a live
//   deck is announced.
// - Add option: appended at the end, so no position moves, and allowed while a round is open (D13). The slide's slots are
//   checked as update_slide checks them: the poll layout of the deck's template, its fonts' widths and the slide's stored
//   surface (for the built-in: at most 8 options, each up to 60 characters). Announced on a live deck.
// A question slide (SW-10 C4) has only results and opens to change, and a guess its real number (C6); none has options to append.
// Per request.
[RegisterPerRequest]
public class PollSettingsCommands(SlideEdits edits, AppDbContext db, PollReader reader, PollEdits pollEdits, IDeckImages images, ITemplates templates, IQuizSlides quizzes)
{
    public const string UPDATE_TOOL = "update_poll";
    public const string ADD_OPTION_TOOL = "add_poll_option";

    public async Task<PollSettings> UpdateAsync(string deckId, int slide, PollSettingsChange change)
    {
        var settings = await edits.EditAsync(deckId, UPDATE_TOOL, async deck =>
        {
            var (poll, current) = await PollAsync(deck.Id, slide);
            // A guess's real number decides what a shown round says, so a change of it takes its turn with Close and Show the
            // answer: poll:<id> after deck:<id>, before the round is read.
            if (PollReader.AskOf(poll.Layout, poll.SlotsJson) is QuestionAsk.Guess)
            {
                await db.LockAsync(Polls.DeckLock(deck.Id));
            }
            if (!change.OnlyLimit && await pollEdits.IsRoundOpenAsync(deck.Id, poll.Id))
            {
                throw new ConflictException($"{PollEdits.POLL_OPEN}: a round of the poll on slide {slide} is open, so its settings can't change; close it first (close_poll)");
            }
            var next = QuestionTypes.Find(poll.Layout) is null
                ? Merge(current, change, PollReader.ContentOf(poll.Layout, poll.SlotsJson).Texts.Count)
                : MergeQuestion(current, change, PollReader.AskOf(poll.Layout, poll.SlotsJson)!);
            var row = await db.Polls.SingleAsync(p => p.SlideId == poll.Id);
            row.Pick = next.Pick;
            row.Max = next.Max;
            row.Results = next.Results;
            row.Correct = next.Correct;
            row.Opens = next.Opens;
            row.Answers = next.Answers;
            row.Answer = next.Answer;
            row.LimitSeconds = next.Limit;
            await db.SaveChangesAsync();
            if (next.Answer != current.Answer)
            {
                await pollEdits.HideAnswerAsync(deck.Id, poll.Id);
            }
            return (next, $"changed the settings of the poll on slide {slide}");
        });
        await pollEdits.AnnounceAsync(deckId, slide);
        return settings;
    }

    public async Task<PollOptionsResult> AddOptionAsync(string deckId, int slide, string text)
    {
        var options = await edits.EditAsync(deckId, ADD_OPTION_TOOL, async deck =>
        {
            var (poll, _) = await PollAsync(deck.Id, slide);
            if (QuestionTypes.Find(poll.Layout) != null)
            {
                throw new BadRequestException($"slide: slide {slide} is not a poll; change its slots with update_slide");
            }
            var slots = JsonNode.Parse(poll.SlotsJson)!.AsObject();
            var list = slots["options"]!.AsArray();
            list.Add(text);
            var element = JsonSerializer.SerializeToElement(slots);
            var template = await templates.ForDeckAsync(deck, CancellationToken.None);
            await SlideChecks.ValidateAsync(images, deck.Id, template, PollRows.LAYOUT, element, poll.Surface);

            var tracked = await db.Slides.SingleAsync(s => s.Id == poll.Id);
            tracked.SlotsJson = SlideJson.ForStorage(element);
            tracked.Revision = deck.Revision;
            await db.SaveChangesAsync();
            return (PollReader.ContentOf(tracked.Layout, tracked.SlotsJson).Texts, $"added option {list.Count} to the poll on slide {slide}");
        });
        await pollEdits.AnnounceAsync(deckId, slide);
        return new PollOptionsResult(options);
    }

    // The poll slide at that 1-based number with its settings: a number outside the deck, or a slide that isn't a poll, is
    // refused naming the argument.
    private async Task<(Slide Slide, PollSettings Settings)> PollAsync(string deckId, int slide)
    {
        var count = await db.Slides.CountAsync(s => s.DeckId == deckId && s.DeletedAt == null);
        if (slide < 1 || slide > count)
        {
            throw new BadRequestException(count == 0 ? "slide: the deck has no slides" : $"slide: must be between 1 and {count}");
        }
        if (await quizzes.FindAsync(deckId, slide) is not null)
        {
            throw new BadRequestException(QuizDrafts.ChangedByUpdateSlide(slide));
        }
        await RefuseSlideWithoutSettingsAsync(deckId, slide);
        return await reader.SlideAsync(deckId, slide) ?? throw new BadRequestException($"slide: slide {slide} is not a poll; add one with add_slide and the poll layout");
    }

    // A slide on a question's layout with no settings row, from a template's own layout of that name. Only update_slide
    // makes the row. A poll without one is a fault, which the read below reports.
    private async Task RefuseSlideWithoutSettingsAsync(string deckId, int slide)
    {
        var found = await db.Slides.Where(s => s.DeckId == deckId && s.DeletedAt == null && s.Position == slide - 1)
            .Select(s => new { s.Id, s.Layout }).SingleAsync();
        if (QuestionTypes.Find(found.Layout) is not null && !await db.Polls.AnyAsync(p => p.SlideId == found.Id))
        {
            throw new BadRequestException(
                $"slide: slide {slide} has no {found.Layout} settings yet; save it with update_slide, giving the {found.Layout} layout's slots (list_layouts shows them), or move it to another layout");
        }
    }

    // The settings with what was given changed. Switching pick to one clears max unless a max is given with it, which the
    // rules then refuse; correct 0 clears the correct answer and limit 0 the time limit. The merged settings are checked by PollSettingsRules.
    public static PollSettings Merge(PollSettings current, PollSettingsChange change, int optionCount)
    {
        RefuseRealNumber(change);
        var pick = change.Pick == null ? current.Pick : ParsePick(change.Pick);
        var max = change.Max ?? (change.Pick != null && pick == PollPick.One ? null : current.Max);
        var results = change.Results == null ? current.Results : ParseResults(change.Results);
        var correct = change.Correct switch
        {
            null => current.Correct,
            0 => null,
            var given => given,
        };
        var opens = change.Opens == null ? current.Opens : ParseOpens(change.Opens);
        var answers = change.Answers == null ? current.Answers : ParseAnswers(change.Answers);
        return Apply(current with { Pick = pick, Max = max, Results = results, Correct = correct, Opens = opens, Answers = answers, Limit = LimitOf(current, change) }, optionCount);
    }

    private static int? LimitOf(PollSettings current, PollSettingsChange change) => change.Limit switch
    {
        null => current.Limit,
        0 => null,
        var given => given,
    };

    // A question's settings (SW-10 C4) with what was given changed: results, opens and the time limit, and on a guess its real number, which
    // must lie in the range of the slide's ask (C6). Its options, if it has any, are no poll's, so PollSettingsRules has
    // nothing else to check.
    public static PollSettings MergeQuestion(PollSettings current, PollSettingsChange change, QuestionAsk ask)
    {
        (string Name, bool Given)[] pollOnly =
            [("pick", change.Pick != null), ("max", change.Max != null), ("correct", change.Correct != null), ("answers", change.Answers != null)];
        if (Array.Find(pollOnly, field => field.Given) is { Name: { } name })
        {
            throw new BadRequestException($"{name}: only on a poll slide");
        }

        var next = current with
        {
            Results = change.Results == null ? current.Results : ParseResults(change.Results),
            Opens = change.Opens == null ? current.Opens : ParseOpens(change.Opens),
            Limit = LimitOf(current, change),
        };
        if (PollSettingsRules.CheckLimit(next) is { } limit)
        {
            throw new BadRequestException(limit);
        }

        if (ask is not QuestionAsk.Guess range)
        {
            RefuseRealNumber(change);
            return next;
        }

        if (change.Answer != null && change.ClearAnswer)
        {
            throw new BadRequestException("answer: give answer or clear_answer, not both");
        }

        next = next with { Answer = change.ClearAnswer ? null : change.Answer ?? current.Answer };
        return PollSettingsRules.Check(next, range) is { } broken ? throw new BadRequestException(broken) : next;
    }

    private static void RefuseRealNumber(PollSettingsChange change)
    {
        if (change.Answer != null)
        {
            throw new BadRequestException("answer: only on a guess slide");
        }

        if (change.ClearAnswer)
        {
            throw new BadRequestException("clear_answer: only on a guess slide");
        }
    }

    // The settings, refused when they don't fit this many options. correct names 0 as the way to clear it.
    public static PollSettings Apply(PollSettings next, int optionCount)
    {
        if (PollSettingsRules.Check(next, optionCount) is { } broken)
        {
            throw new BadRequestException(broken.StartsWith("correct:", StringComparison.Ordinal) ? $"{broken}, or 0 to clear it" : broken);
        }

        return next;
    }

    private static PollPick ParsePick(string value) => value switch
    {
        "one" => PollPick.One,
        "upTo" => PollPick.UpTo,
        _ => throw new BadRequestException("pick: must be one of 'one', 'upTo'"),
    };

    private static PollResults ParseResults(string value) => value switch
    {
        "live" => PollResults.Live,
        "afterAnswer" => PollResults.AfterAnswer,
        "afterClose" => PollResults.AfterClose,
        _ => throw new BadRequestException("results: must be one of 'live', 'afterAnswer', 'afterClose'"),
    };

    private static PollOpens ParseOpens(string value) => value switch
    {
        "onArrival" => PollOpens.OnArrival,
        "manual" => PollOpens.Manual,
        _ => throw new BadRequestException("opens: must be one of 'onArrival', 'manual'"),
    };

    private static PollAnswersForm ParseAnswers(string value) => value switch
    {
        "choice" => PollAnswersForm.Choice,
        "text" => PollAnswersForm.Text,
        "cloud" => PollAnswersForm.Cloud,
        _ => throw new BadRequestException("answers: must be one of 'choice', 'text', 'cloud'"),
    };
}
