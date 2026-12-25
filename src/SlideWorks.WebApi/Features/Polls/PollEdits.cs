using System.Text.Json;
using System.Text.Json.Nodes;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Render.Print;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Polls;

// What an edit of a poll slide must keep true (V1, D13) and who must hear about it, shared by update_slide (SlideEdits) and
// the poll tools (PollSettingsCommands). While a round is open on the slide, its option count can't shrink and its order
// can't change, because answers are known by position; text may be fixed and options appended. A settings row must stay
// valid for the options the slide ends up with, so correct and max never point at an option that is gone. Every check
// throws before the caller writes anything.
//
// A question slide (SW-10 C4) is checked too: while a round is open its shape can't change and no text can move to another
// position; rewording is always allowed. A guess's range must keep its real number inside it (C6). A slide edit holds deck:<id> and a round poll:<id>, so an edit of a slide that runs
// rounds takes poll:<id> as well, after its own lock, or a round could open on Postgres with a shape the slide is losing.
// Nothing that holds poll:<id> takes deck:<id>. Per request, because it uses the database.
[RegisterPerRequest]
public class PollEdits(AppDbContext db, PollReader reader, PollRows rows, IAudienceRelay relay, IPollPublisher publisher, PrintSessions talks)
{
    // True when a round is really open (not a draft) on that slide in the deck's live audience session.
    public async Task<bool> IsRoundOpenAsync(string deckId, Guid slideId)
        => await reader.LiveSessionAsync(deckId) is { } session
            && await rows.OpenRoundAsync(session) is { OpenedAt: not null } round
            && round.SlideId == slideId;

    // The code a refused edit starts its message with when a round is open on the slide: nothing can close a round whose slide
    // is gone or no longer a poll, because IPolls addresses a poll by its slide's number, so the caller closes the poll first.
    public const string POLL_OPEN = "poll_open";

    // Refuses, before the caller writes anything, when a round is really open on the slide (a draft or a closed round doesn't
    // block): what the slide is about to stop being, such as "deleted" or "a poll". Slides can't close the round itself,
    // because the lifecycle is IPolls' and runs in a transaction of its own. The caller's transaction keeps poll:<id>, so no
    // round opens on the slide before it commits.
    public async Task RequireNoOpenRoundAsync(string deckId, Slide slide, string change)
    {
        if (!QuestionTypes.RunsRounds(slide.Layout))
        {
            return;
        }
        await db.LockAsync(Polls.DeckLock(deckId));
        if (await IsRoundOpenAsync(deckId, slide.Id))
        {
            throw RoundIsOpen(change);
        }
    }

    // Asked by update_slide before it copies a drawn picture, so that an edit a round already open refuses never copies one
    // and then has to delete it while the room is answering. Only a change of layout can bring a picture to such a slide.
    // It takes no lock, so CheckSlideEditAsync asks again under it, for a round that opens in between. It reads the round
    // untracked (AnyAsync), so that second read sees the database and not what was read here.
    public async Task RefuseNewLayoutOfOpenRoundAsync(string deckId, Slide slide, string newLayout)
    {
        if (newLayout == slide.Layout || !QuestionTypes.RunsRounds(slide.Layout)
            || await reader.LiveSessionAsync(deckId) is not { } session)
        {
            return;
        }
        if (await db.PollRounds.AnyAsync(r => r.SessionId == session && r.SlideId == slide.Id && r.Kind == PollKind.Slide
            && r.OpenedAt != null && r.ClosedAt == null))
        {
            throw RoundIsOpen(NEW_LAYOUT);
        }
    }

    private const string NEW_LAYOUT = "changed to another layout";

    private static ConflictException RoundIsOpen(string change)
        => new($"{POLL_OPEN}: a round of this poll is open, so the slide can't be {change}; close the poll first (close_poll)");

    // Checks update_slide's new layout and slots against the slide as it is. Returns true when the deck is live and the
    // presenter's view of the slide changed, so the caller announces it after its commit: a poll's question or options, a
    // question's texts or settings (min, max, labels, find, voting), or a slide that changed to or from a question.
    public async Task<bool> CheckSlideEditAsync(string deckId, Slide slide, string newLayout, JsonElement newSlots)
    {
        var ran = QuestionTypes.RunsRounds(slide.Layout);
        var runs = QuestionTypes.RunsRounds(newLayout);
        if (!ran && !runs)
        {
            return false;
        }
        if (newLayout != slide.Layout)
        {
            await RequireNoOpenRoundAsync(deckId, slide, NEW_LAYOUT);
        }
        if (!runs)
        {
            return false;
        }
        await db.LockAsync(Polls.DeckLock(deckId));

        var changed = QuestionTypes.Find(newLayout) is { } type
            ? await CheckQuestionEditAsync(deckId, slide, type, newSlots)
            : await CheckPollEditAsync(deckId, slide, newSlots);
        return changed && await reader.LiveSessionAsync(deckId) != null;
    }

    private async Task<bool> CheckQuestionEditAsync(string deckId, Slide slide, IQuestionType type, JsonElement newSlots)
    {
        // Without a settings row the slide was never this question (a template's own layout of the name), so it has no old
        // shape or texts to keep.
        if (slide.Layout != type.Layout || await rows.SettingsAsync(slide.Id) is null)
        {
            return true;
        }
        var stored = SlideJson.ForStorage(newSlots);
        var (oldQuestion, oldTexts) = PollReader.ContentOf(slide.Layout, slide.SlotsJson);
        var (question, texts) = PollReader.ContentOf(type.Layout, stored);
        if (await IsRoundOpenAsync(deckId, slide.Id))
        {
            CheckQuestionKeepsItsShape(type, slide.SlotsJson, stored);
        }
        await CheckRealNumberStaysInRangeAsync(slide.Id, PollReader.AskOf(type.Layout, stored)!);
        return question != oldQuestion
            || !texts.SequenceEqual(oldTexts, StringComparer.Ordinal)
            || !Equals(PollReader.AskOf(type.Layout, stored), PollReader.AskOf(slide.Layout, slide.SlotsJson));
    }

    // Refused as a poll's correct option that an edit leaves behind is (C6). Only a guess's ask has a range.
    private async Task CheckRealNumberStaysInRangeAsync(Guid slideId, QuestionAsk ask)
    {
        if (ask is not QuestionAsk.Guess range || await rows.SettingsAsync(slideId) is not { } settings
            || PollSettingsRules.Check(settings, range) is not { } broken)
        {
            return;
        }
        var slot = settings.Answer < range.Lowest ? "lowest" : "highest";
        throw new BadRequestException($"slots.{slot}: {broken}; change or clear the real number with update_poll first (clear_answer)");
    }

    // True when the slide was a question, or was a poll whose question or options changed. A slide that was neither has no
    // view to bring up to date.
    private async Task<bool> CheckPollEditAsync(string deckId, Slide slide, JsonElement newSlots)
    {
        var wasPoll = slide.Layout == PollRows.LAYOUT;
        var open = wasPoll && await IsRoundOpenAsync(deckId, slide.Id);

        var (question, options) = PollReader.ContentOf(PollRows.LAYOUT, SlideJson.ForStorage(newSlots));
        var settings = await rows.SettingsAsync(slide.Id) ?? PollSettings.Default;
        if (PollSettingsRules.Check(settings, options.Count) is { } broken)
        {
            throw new BadRequestException(wasPoll
                ? $"slots.options: {broken}; change the poll's settings with update_poll first"
                : $"slots.options: this slide's saved poll settings don't fit its options ({broken}); give it options they fit");
        }
        if (!wasPoll)
        {
            return QuestionTypes.Find(slide.Layout) != null;
        }

        var (oldQuestion, oldOptions) = PollReader.ContentOf(slide.Layout, slide.SlotsJson);
        if (open)
        {
            CheckOptionsKeepTheirPlaces(oldOptions, options);
        }
        return question != oldQuestion || !options.SequenceEqual(oldOptions, StringComparer.Ordinal);
    }

    // A guess's real number that changed or went was never shown (C6): the slide's last closed round in the deck's newest
    // talk stops showing its answer, so the presenter has to show it again. The newest talk, live or ended, because print
    // reads it: once it has ended, a number set for the next one must not be printed with it. Only that round can show one.
    // Runs inside the caller's transaction, which holds deck:<id>, and takes poll:<id>, which Show the answer holds.
    public async Task HideAnswerAsync(string deckId, Guid slideId)
    {
        await db.LockAsync(Polls.DeckLock(deckId));
        if (await talks.NewestAsync(deckId, CancellationToken.None) is not { } session
            || (await reader.RoundsAsync(slideId, session, tracked: true)).LastOrDefault(PollReader.IsClosed) is not { AnswerShownAt: not null } last)
        {
            return;
        }
        last.AnswerShownAt = null;
        await db.SaveChangesAsync();
    }

    // After the commit: the audience state, then the poll events, one after the other (V4).
    public async Task AnnounceAsync(string deckId, int slide)
    {
        await relay.RefreshAsync(deckId);
        await publisher.PublishAsync(deckId, slide);
    }

    // While a round is open the options are known by position, so what a position says can't move to another: the count can't
    // shrink, and no position, appended ones included, may take the text a different position had (trimmed, ignoring case).
    // That catches a swap, a shift (removing an option by moving the rest up), a reorder and an insert before the last option
    // (which leaves the old last option as a new one with no answers), even when another text is reworded at the same time.
    // Rewording an option in place and appending a text no option had still pass. Rewording two options into each other's
    // places at once can't be told from two rewords, and is allowed.
    private static void CheckOptionsKeepTheirPlaces(IReadOnlyList<string> was, IReadOnlyList<string> now)
    {
        if (now.Count < was.Count)
        {
            throw new BadRequestException($"slots.options: a round is open, so the options can't shrink from {was.Count} to {now.Count}; close the poll first (close_poll)");
        }
        if (TextPlaces.FirstMoved(was, now) is var (position, taken))
        {
            throw new BadRequestException(
                $"slots.options: a round is open, so option {position + 1} can't take option {taken + 1}'s text, which would move answers between options; add a new option at the end with add_poll_option, reword options in place, or close the poll first (close_poll)");
        }
    }

    // While a question's round is open (SW-10 C4) its shape can't change, and its texts keep their places by the options' rule.
    private static void CheckQuestionKeepsItsShape(IQuestionType type, string was, string now)
    {
        var (_, oldTexts) = PollReader.ContentOf(type.Layout, was);
        var (_, texts) = PollReader.ContentOf(type.Layout, now);
        if (PollReader.ShapeOf(type.Layout, was) != PollReader.ShapeOf(type.Layout, now))
        {
            var slot = texts.Count != oldTexts.Count ? type.TextsSlot! : SlotThatChangesShape(type, was, now);
            var what = slot == type.TextsSlot ? $"the number of {slot}" : slot;
            throw new BadRequestException($"slots.{slot}: a round is open, so {what} can't change; close the poll first (close_poll)");
        }
        if (TextPlaces.FirstMoved(oldTexts, texts) != null)
        {
            throw new BadRequestException($"slots.{type.TextsSlot}: a round is open, so the order of the {type.TextsSlot} can't change; close the poll first (close_poll)");
        }
    }

    // The first slot whose new value, on its own, gives the old slots another shape. A slot left out and one written as its
    // default read the same, as the type reads them.
    private static string SlotThatChangesShape(IQuestionType type, string was, string now)
    {
        var next = JsonNode.Parse(now)!.AsObject();
        var names = next.Select(p => p.Key).Union(JsonNode.Parse(was)!.AsObject().Select(p => p.Key));
        return names.First(name =>
        {
            var one = JsonNode.Parse(was)!.AsObject();
            one.Remove(name);
            if (next.TryGetPropertyValue(name, out var value))
            {
                one[name] = value?.DeepClone();
            }
            return PollReader.ShapeOf(type.Layout, one.ToJsonString()) != PollReader.ShapeOf(type.Layout, was);
        });
    }
}
