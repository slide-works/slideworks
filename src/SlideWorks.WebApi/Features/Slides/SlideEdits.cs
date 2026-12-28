using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.Core.Polls.Questions;
using SlideWorks.Core.Polls.Quiz;
using SlideWorks.Core.Slides;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Features.Images.Drafts;
using SlideWorks.WebApi.Features.Images.Drafts.Adopt;
using SlideWorks.WebApi.Features.Look;
using SlideWorks.WebApi.Features.Polls;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.Quiz;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Slides;

// Changes to slides that already exist (K5, K6): update_slide, move_slide, delete_slide and set_notes. Each one runs in
// one transaction (EF opens it with SQLite's BEGIN IMMEDIATE, which is what makes writes run one at a time) that first
// takes the deck's next revision; stamps every slide it changes or renumbers with that revision; records one activity entry (K7); and publishes one DeckChanged (K9).
// Slide numbers are 1-based among the live slides, and live positions stay 0..n-1 with no gaps.
[RegisterPerRequest]
public class SlideEdits(
    AppDbContext db,
    ICurrentActor actor,
    IDeckAccess access,
    IDeckImages images,
    IDraftPictures drafts,
    IActivityLog activity,
    IDeckEvents events,
    IPublicUrls urls,
    ITemplates templates,
    PollRows pollRows,
    PollEdits pollEdits,
    QuizEdits quizEdits,
    IQuizChanges quizChanges,
    IDeckTranslations translations,
    TimeProvider clock,
    ILogger<SlideEdits> logger)
{
    public const string UPDATE_TOOL = "update_slide";
    public const string MOVE_TOOL = "move_slide";
    public const string DELETE_TOOL = "delete_slide";
    public const string SET_NOTES_TOOL = "set_notes";

    // Refused with a conflict when the slide at that number no longer carries the revision the caller read.
    //
    // A poll slide is also checked against its poll (PollEdits): while a round is open its options can't shrink or change
    // order, and its settings must still fit its options. Reworded options and a reworded question on a live deck are
    // announced to the audience and the presenter after the commit. So is a question slide (SW-10), whose shape can't change
    // while a round is open; a slide that becomes another type gets that type's settings.
    public async Task<UpdateSlideResult> UpdateAsync(UpdateSlideRequest request)
    {
        var announce = false;
        var corrected = false;
        var adopted = new AdoptedPictures(drafts, request.Deck, logger);
        var result = await EditAsync(request.Deck, UPDATE_TOOL, async deck =>
        {
            CheckNumber(request.Slide, await Live(deck.Id).CountAsync(), "slide");
            var slide = await Live(deck.Id).SingleAsync(s => s.Position == request.Slide - 1);
            if (slide.Revision != request.Revision)
            {
                throw new ConflictException($"Slide {request.Slide} changed since revision {request.Revision}; read it again with get_deck");
            }
            var layout = request.Layout ?? slide.Layout;
            var slots = request.Slots;
            // The surface the slide will have: the one given (null clears it), else the one it has. A layout that
            // cannot take it refuses the write; nothing clears a stored surface but the caller.
            var template = await templates.ForDeckAsync(deck, CancellationToken.None);
            // A move to another layout with no surface given drops a surface that was filled in for the old layout (a dark
            // custom layout's), so the new layout stores what add_slide would store for it. A surface the caller set stays.
            var autoFilled = request.Surface is null && layout != slide.Layout && slide.Surface is not null
                && slide.Surface == SlideChecks.SurfaceToStore(template, slide.Layout, null);
            var kept = autoFilled ? null : slide.Surface;
            var surface = request.Surface is { } given ? given.Value : kept;
            var keptTitle = slide.Layout == QuizContent.LAYOUT ? QuizContent.TitleOf(SlideJson.Slots(slide)) : null;
            // The timer the slide will have: the one given (null removes it), else the one it has.
            var timer = request.Timer is { } sent ? SlideTimerRules.Read(sent.Value) : new SlideTimerReading(SlideJson.Timer(slide), []);
            var (definition, report) = await SlideChecks.ReportAsync(drafts.Over(images), deck.Id, template, layout, slots, surface, keptTitle, timer.Timer);
            var errors = report.Errors.Concat(SlideCommands.TimerErrors(layout, timer)).ToList();
            if (errors.Count > 0)
            {
                var refusal = QuizDrafts.WithSlotErrors(slide.Layout, layout, slots, request.Quiz, errors);
                // Only a timer the caller didn't send: they may not know the slide has one.
                throw new BadRequestException(request.Timer is null && CannotHold(definition, slots, timer.Timer)
                    ? $"{refusal}; send \"timer\": null to remove it"
                    : refusal);
            }
            SlideChecks.CheckPart(request.Part, DeckParts.Read(deck).Count);
            // After every check of the slide itself. A layout an open round already refuses is turned away before anything is
            // copied. The round's full check comes after the copy, because it takes the lock that answers wait for; a refusal
            // from there, for a round that opened in between, drops the copies and rolls the rows back.
            await pollEdits.RefuseNewLayoutOfOpenRoundAsync(deck.Id, slide, layout);
            adopted.Add(await drafts.AdoptAsync(deck.Id, layout, slots, CancellationToken.None));
            announce = await pollEdits.CheckSlideEditAsync(deck.Id, slide, layout, slots);
            var quiz = await quizEdits.CheckSlideEditAsync(deck.Id, slide, layout, slots, request.Quiz);

            var was = slide.Layout;
            slide.Layout = layout;
            slide.SlotsJson = SlideJson.ForStorage(slots);
            // The stored lines follow their text to the new slots (D13); while translations are off they are left as they are.
            var translationWarnings = StaleWarnings.Rekey(slide, definition, SlideJson.Slots(slide), await translations.ForDeckAsync(deck.Id), request.Slide);
            slide.Steps = SlideSteps.Count(definition, slots);
            slide.Surface = SlideChecks.SurfaceToStore(template, layout, surface);
            // Left out leaves the stored text as it is.
            if (request.Timer is not null)
            {
                slide.TimerJson = SlideJson.ForStorage(timer.Timer);
            }
            if (request.Notes is { } notes)
            {
                slide.Notes = notes.Value;
            }

            slide.Part = request.Part ?? slide.Part;
            var deepDive = DeepDiveChange(slide.DeepDive, request.DeepDive);
            slide.DeepDive = request.DeepDive ?? slide.DeepDive;
            slide.Revision = deck.Revision;
            await db.SaveChangesAsync();
            var removed = false;
            if (QuestionTypes.RunsRounds(layout))
            {
                var results = QuestionTypes.Find(layout)?.DefaultResults ?? PollSettings.Default.Results;
                await pollRows.EnsureAsync(slide.Id, deck.Id, PollSettings.Default with { Results = results });
                // A change of type, to or from a question. Anything else keeps the settings the slide has saved.
                if (was != layout && (QuestionTypes.Find(layout) ?? QuestionTypes.Find(was)) != null)
                {
                    removed = await pollRows.RetypeAsync(slide.Id, results);
                }
            }
            else if (QuestionTypes.Find(was) != null)
            {
                // A question that becomes a slide without rounds keeps its row. Reset it now, or a later change to a poll,
                // which comes from neither side of a question, would carry a guess's real number onto the poll.
                removed = await pollRows.RetypeAsync(slide.Id, PollSettings.Default.Results);
            }
            if (removed)
            {
                await pollEdits.HideAnswerAsync(deck.Id, slide.Id);
            }
            // After the poll's writes, which keep the row a slide that was a quiz has.
            if (quiz is not null)
            {
                corrected = await quizEdits.ApplyAsync(deck.Id, slide.Id, quiz);
                announce |= quiz.Announce || corrected;
            }
            var warnings = LayoutWarnings.For(template, request.Slide, layout).Concat(translationWarnings).ToList();
            var updated = new UpdateSlideResult(request.Slide, slide.Steps, slide.Revision, urls.Deck(deck.Id, deck.Slug, request.Slide), warnings, quiz?.Settings);
            return (updated, $"updated slide {request.Slide} ({layout}){deepDive}");
        }, adopted);

        if (corrected)
        {
            quizChanges.Changed(request.Deck, request.Slide);
        }
        // The audience is refreshed as well as the presenter, so a corrected answer that is already shown reaches the phones.
        if (announce)
        {
            await pollEdits.AnnounceAsync(request.Deck, request.Slide);
        }
        return result;
    }

    // The slides between the old and the new place shift by one toward the gap, and they and the moved slide get the new
    // revision, so an old number plus an old revision never matches a moved slide.
    public Task<MoveSlideResult> MoveAsync(string deckId, int slide, int to)
        => EditAsync(deckId, MOVE_TOOL, async deck =>
        {
            var count = await Live(deck.Id).CountAsync();
            CheckNumber(slide, count, "slide");
            CheckNumber(to, count, "to");
            int from = slide - 1, target = to - 1;
            var moved = await Live(deck.Id).Where(s => s.Position == from).Select(s => s.Id).SingleAsync();
            if (target < from)
            {
                await Live(deck.Id).Where(s => s.Position >= target && s.Position < from)
                    .ExecuteUpdateAsync(set => set.SetProperty(s => s.Position, s => s.Position + 1).SetProperty(s => s.Revision, deck.Revision));
            }
            else if (target > from)
            {
                await Live(deck.Id).Where(s => s.Position > from && s.Position <= target)
                    .ExecuteUpdateAsync(set => set.SetProperty(s => s.Position, s => s.Position - 1).SetProperty(s => s.Revision, deck.Revision));
            }
            await db.Slides.Where(s => s.Id == moved)
                .ExecuteUpdateAsync(set => set.SetProperty(s => s.Position, target).SetProperty(s => s.Revision, deck.Revision));
            return (new MoveSlideResult(to, deck.Revision, urls.Deck(deck.Id, deck.Slug, to)), $"moved slide {slide} to {to}");
        });

    // A soft delete: the slide is kept with DeletedAt set. Every later slide moves up one to close the gap and gets the new
    // revision.
    public Task<DeleteSlideResult> DeleteAsync(string deckId, int slide)
        => EditAsync(deckId, DELETE_TOOL, async deck =>
        {
            var count = await Live(deck.Id).CountAsync();
            CheckNumber(slide, count, "slide");
            var position = slide - 1;
            var deleted = await Live(deck.Id).SingleAsync(s => s.Position == position);
            await pollEdits.RequireNoOpenRoundAsync(deck.Id, deleted, "deleted");
            await quizEdits.RequireNotRunningAsync(deck.Id, deleted);
            deleted.DeletedAt = clock.GetUtcNow();
            deleted.Revision = deck.Revision;
            await db.SaveChangesAsync();
            await Live(deck.Id).Where(s => s.Position > position)
                .ExecuteUpdateAsync(set => set.SetProperty(s => s.Position, s => s.Position - 1).SetProperty(s => s.Revision, deck.Revision));
            return (new DeleteSlideResult(slide, count - 1, deck.Revision), $"deleted slide {slide} ({deleted.Layout})");
        });

    // Sets the notes of every slide listed, as one change with one activity entry. The tool passes notes and its entries
    // as it bound them, so a missing list or a null entry is refused here with a message naming it.
    public Task<SetNotesResult> SetNotesAsync(string deckId, IReadOnlyList<SlideNote?>? given)
        => EditAsync(deckId, SET_NOTES_TOOL, async deck =>
        {
            var notes = CheckNotes(given, await Live(deck.Id).CountAsync());
            var positions = notes.Select(note => note.Slide - 1).ToList();
            var slides = await Live(deck.Id).Where(s => positions.Contains(s.Position)).ToDictionaryAsync(s => s.Position);
            foreach (var note in notes)
            {
                var slide = slides[note.Slide - 1];
                slide.Notes = string.IsNullOrWhiteSpace(note.Text) ? null : note.Text;
                slide.Revision = deck.Revision;
            }
            await db.SaveChangesAsync();
            var numbers = notes.Select(note => note.Slide).ToList();
            var summary = numbers.Count == 1 ? $"set notes on slide {numbers[0]}" : $"set notes on slides {string.Join(", ", numbers)}";
            return (new SetNotesResult(numbers, deck.Revision), summary);
        });

    // The one transaction every slide edit runs in; the poll tools (PollSettingsCommands) use it for theirs. A caller must not
    // delete a slide or change its layout inside it: those are DeleteAsync and UpdateAsync, which refuse while a poll round is
    // open on the slide (PollEdits.RequireNoOpenRoundAsync), and nothing else can close a round whose slide is gone. The guard
    // test SlideEditsCallerGuardTests lists who may call it.
    public async Task<T> EditAsync<T>(string deckId, string tool, Func<Deck, Task<(T Result, string Summary)>> edit, AdoptedPictures? adopted = null)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }

        T result;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            try
            {
                // Invariant: one write per deck at a time, so a revision check, a move or a delete never reads a position another
                // edit is changing. The lock is the same name image completion and the sweeper take, never nested. A refused edit
                // throws before the commit, so the revision it took is rolled back with everything else.
                await db.LockAsync($"deck:{deckId}");
                await db.Decks.Where(d => d.Id == deckId)
                    .ExecuteUpdateAsync(set => set.SetProperty(d => d.Revision, d => d.Revision + 1).SetProperty(d => d.UpdatedAt, clock.GetUtcNow()));
                var deck = await db.RequireDeckAsync(deckId, tracking: false);
                (result, var summary) = await edit(deck);
                await activity.RecordAsync(deck.Id, ActivityEntry.By(actor, tool, summary));
                await (adopted?.CommitAsync(transaction) ?? transaction.CommitAsync());
            }
            catch when (adopted is not null)
            {
                await adopted.FailedAsync();
                throw;
            }
        }

        await events.PublishAsync(new DeckChanged(deckId));
        return result;
    }

    // True when this layout, with these slots, takes no timer at all. The timer layout needs one, so it is never one of them.
    private static bool CannotHold(LayoutDefinition definition, JsonElement slots, SlideTimer? timer)
    {
        if (definition.Name == "timer")
        {
            return false;
        }

        var validation = new SlotValidation();
        SlideTimerRules.Check(definition, slots, timer, validation);
        return validation.ErrorCount > 0;
    }

    // The activity summary's tail when update_slide sets or clears the deep-dive mark, else nothing.
    private static string DeepDiveChange(bool was, bool? given)
    {
        if (given is null || given == was)
        {
            return "";
        }
        return given.Value ? " and marked it a deep dive" : " and cleared its deep-dive mark";
    }

    private IQueryable<Slide> Live(string deckId) => db.Slides.Where(s => s.DeckId == deckId && s.DeletedAt == null);

    private static void CheckNumber(int number, int count, string field)
    {
        if (number >= 1 && number <= count)
        {
            return;
        }
        throw new BadRequestException(count == 0 ? $"{field}: the deck has no slides" : $"{field}: must be between 1 and {count}");
    }

    private static IReadOnlyList<SlideNote> CheckNotes(IReadOnlyList<SlideNote?>? notes, int count)
    {
        if (notes == null)
        {
            throw new BadRequestException("notes: required");
        }
        if (notes.Count == 0)
        {
            throw new BadRequestException("notes: list at least one slide");
        }
        var seen = new HashSet<int>();
        var checkedNotes = new List<SlideNote>(notes.Count);
        for (var index = 0; index < notes.Count; index++)
        {
            var note = notes[index] ?? throw new BadRequestException($"notes[{index}]: must be an object with slide and text");
            checkedNotes.Add(note);
            CheckNumber(note.Slide, count, $"notes[{index}].slide");
            if (!seen.Add(note.Slide))
            {
                throw new BadRequestException($"notes[{index}].slide: slide {note.Slide} is listed twice");
            }
            if (note.Text is { Length: > SlideChecks.NOTES_MAX_LENGTH })
            {
                throw new BadRequestException($"notes[{index}].text: at most {SlideChecks.NOTES_MAX_LENGTH} characters");
            }
        }
        return checkedNotes;
    }
}
