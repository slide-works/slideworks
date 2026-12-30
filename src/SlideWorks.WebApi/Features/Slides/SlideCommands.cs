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
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Realtime;

namespace SlideWorks.WebApi.Features.Slides;

// Adds slides (K5), for the add_slide tool. Agents change slides through MCP only in SW-1 (D15).
[RegisterPerRequest]
public class SlideCommands(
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
    QuizEdits quizEdits,
    TimeProvider clock,
    ILogger<SlideCommands> logger)
{
    public const string ADD_TOOL = "add_slide";

    public async Task<AddSlideResult> AddAsync(AddSlideRequest request)
        => (await AddOneAsync(request, place: null, stored: null))!;

    // AddAsync for a caller that decides inside the write. place runs in the transaction with deck:<id> held, so no other
    // write moves a slide under it: it gives the 1-based position (the request's is not read), or null to decline, and then
    // nothing is written and the answer is null. stored runs with the new slide's id before the commit, so what it writes
    // goes in with the slide or not at all. A person's action on the web, so its activity entry names no tool.
    public Task<AddSlideResult?> AddPlacedAsync(AddSlideRequest request, Func<Task<int?>> place, Func<Guid, Task> stored)
        => AddOneAsync(request, place, stored);

    private async Task<AddSlideResult?> AddOneAsync(AddSlideRequest request, Func<Task<int?>>? place, Func<Guid, Task>? stored)
    {
        if (!await access.CanEditAsync(request.Deck, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        var slots = request.Slots;

        Slide slide;
        Deck deck;
        ResolvedTemplate template;
        PollSettings? storedPoll = null;
        QuizSettings? quiz;
        var adopted = new AdoptedPictures(drafts, request.Deck, logger);
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            try
            {
                // Invariant: one write per deck at a time, so revisions and slide positions stay gapless. The lock is first in the
                // transaction (the same name image completion and the sweeper take, never nested); SQLite's BEGIN IMMEDIATE does it there.
                await db.LockAsync($"deck:{request.Deck}");
                var wanted = request.Position;
                if (place != null)
                {
                    wanted = await place();
                    if (wanted == null)
                    {
                        return null;
                    }
                }
                await db.Decks.Where(d => d.Id == request.Deck)
                    .ExecuteUpdateAsync(set => set.SetProperty(d => d.Revision, d => d.Revision + 1).SetProperty(d => d.UpdatedAt, clock.GetUtcNow()));
                deck = await db.RequireDeckAsync(request.Deck, tracking: false);

                // Checked inside the transaction, against the template the deck has now. A refusal rolls the revision back.
                template = await templates.ForDeckAsync(deck, CancellationToken.None);
                var timer = SlideTimerRules.Read(request.Timer);
                var (definition, report) = await SlideChecks.ReportAsync(drafts.Over(images), deck.Id, template, request.Layout, slots, request.Surface, timer: timer.Timer);
                var errors = report.Errors.Concat(TimerErrors(request.Layout, timer)).ToList();
                if (errors.Count > 0)
                {
                    throw new BadRequestException(QuizDrafts.WithSlotErrors(null, request.Layout, slots, request.Quiz, errors));
                }
                var pollSettings = ResolvePoll(request.Layout, slots, request.Poll);
                quiz = QuizDrafts.ForNewSlide(request.Layout, slots, request.Quiz);
                if (request.Notes is { Length: > SlideChecks.NOTES_MAX_LENGTH })
                {
                    throw new BadRequestException($"notes: at most {SlideChecks.NOTES_MAX_LENGTH} characters");
                }
                SlideChecks.CheckPart(request.Part, DeckParts.Read(deck).Count);
                var count = await db.Slides.CountAsync(s => s.DeckId == deck.Id && s.DeletedAt == null);
                var position = Position(wanted, count);
                // After every other check, so a refused slide leaves the drafts it names.
                adopted.Add(await drafts.AdoptAsync(deck.Id, request.Layout, slots, CancellationToken.None));

                // Every later slide moves down one and is stamped with the new revision, so an old slide number plus an old
                // revision can never match a moved slide (K5).
                await db.Slides.Where(s => s.DeckId == deck.Id && s.DeletedAt == null && s.Position >= position)
                    .ExecuteUpdateAsync(set => set.SetProperty(s => s.Position, s => s.Position + 1).SetProperty(s => s.Revision, deck.Revision));
                slide = new Slide
                {
                    Id = Guid.NewGuid(),
                    DeckId = deck.Id,
                    Position = position,
                    Layout = request.Layout,
                    Part = request.Part,
                    SlotsJson = SlideJson.ForStorage(slots),
                    Notes = string.IsNullOrWhiteSpace(request.Notes) ? null : request.Notes,
                    Steps = SlideSteps.Count(definition, slots),
                    Revision = deck.Revision,
                    DeepDive = request.DeepDive ?? false,
                    Surface = SlideChecks.SurfaceToStore(template, request.Layout, request.Surface),
                    TimerJson = SlideJson.ForStorage(timer.Timer),
                };
                db.Slides.Add(slide);
                await db.SaveChangesAsync();
                if (QuestionTypes.RunsRounds(slide.Layout))
                {
                    await pollRows.EnsureAsync(slide.Id, deck.Id, pollSettings);
                    storedPoll = pollSettings;
                }
                await quizEdits.StoreAsync(slide.Id, deck.Id, quiz);
                await activity.RecordAsync(deck.Id, ActivityEntry.By(actor, place == null ? ADD_TOOL : null, $"added slide {position + 1} ({slide.Layout}){(slide.DeepDive ? " as a deep dive" : "")}"));
                if (stored != null)
                {
                    await stored(slide.Id);
                }
                await adopted.CommitAsync(transaction);
            }
            catch
            {
                await adopted.FailedAsync();
                throw;
            }
        }

        await events.PublishAsync(new DeckChanged(deck.Id));
        var number = slide.Position + 1;
        var warnings = LayoutWarnings.For(template, number, slide.Layout);
        return new AddSlideResult(number, slide.Steps, slide.Revision, urls.Deck(deck.Id, deck.Slug, number), warnings, storedPoll, quiz);
    }

    public const string ADD_MANY_TOOL = "add_slides";

    // The slides that fit are stored in the given order, at one position. A slide that does not fit is reported
    // and left out: it does not move the others and it does not take a number. Nothing is written when none fit.
    public async Task<AddSlidesResult> AddManyAsync(string deckId, IReadOnlyList<SlideDraft?>? slideDrafts, int? position)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(DeckReader.NOT_FOUND);
        }
        if (slideDrafts is null || slideDrafts.Count == 0)
        {
            throw new BadRequestException("slides: at least 1");
        }
        if (slideDrafts.Any(draft => draft is null))
        {
            throw new BadRequestException("slides: an entry is missing");
        }

        var adopted = new AdoptedPictures(drafts, deckId, logger);
        AddSlidesResult added;
        await using (var transaction = await db.Database.BeginTransactionAsync())
        {
            try
            {
                // Invariant: one write per deck at a time (see AddAsync). The lock is first in the transaction, so the deck, template,
                // parts and every draft check below see the deck as it is when the write lands; a look or parts change cannot slip between.
                await db.LockAsync($"deck:{deckId}");
                var deck = await db.RequireDeckAsync(deckId, tracking: false);
                var template = await templates.ForDeckAsync(deck, CancellationToken.None);
                var partCount = DeckParts.Read(deck).Count;
                var prepared = new List<PreparedSlide>(slideDrafts.Count);
                for (var index = 0; index < slideDrafts.Count; index++)
                {
                    prepared.Add(await PrepareAsync(deck.Id, template, partCount, index, slideDrafts[index]!, adopted));
                }

                var accepted = prepared.Where(item => item.Error is null).ToList();
                if (accepted.Count == 0)
                {
                    return new AddSlidesResult(deck.Revision, 0, prepared.Select(item => item.Result()).ToList());
                }

                var count = await db.Slides.CountAsync(s => s.DeckId == deck.Id && s.DeletedAt == null);
                var start = Position(position, count);

                await db.Decks.Where(d => d.Id == deck.Id)
                    .ExecuteUpdateAsync(set => set.SetProperty(d => d.Revision, d => d.Revision + 1).SetProperty(d => d.UpdatedAt, clock.GetUtcNow()));
                deck = await db.RequireDeckAsync(deck.Id, tracking: false);
                await db.Slides.Where(s => s.DeckId == deck.Id && s.DeletedAt == null && s.Position >= start)
                    .ExecuteUpdateAsync(set => set.SetProperty(s => s.Position, s => s.Position + accepted.Count).SetProperty(s => s.Revision, deck.Revision));

                var number = start + 1;
                foreach (var item in accepted)
                {
                    var slide = new Slide
                    {
                        Id = Guid.NewGuid(),
                        DeckId = deck.Id,
                        Position = number - 1,
                        Layout = item.Draft.Layout,
                        Part = item.Draft.Part,
                        SlotsJson = SlideJson.ForStorage(item.Draft.Slots),
                        Notes = string.IsNullOrWhiteSpace(item.Draft.Notes) ? null : item.Draft.Notes,
                        Steps = item.Steps,
                        Revision = deck.Revision,
                        DeepDive = item.Draft.DeepDive ?? false,
                        Surface = SlideChecks.SurfaceToStore(template, item.Draft.Layout, item.Draft.Surface),
                        TimerJson = SlideJson.ForStorage(item.Timer),
                    };
                    db.Slides.Add(slide);
                    if (QuestionTypes.RunsRounds(slide.Layout))
                    {
                        await db.SaveChangesAsync();
                        await pollRows.EnsureAsync(slide.Id, deck.Id, item.Poll);
                    }
                    if (item.Quiz is not null)
                    {
                        await db.SaveChangesAsync();
                        await quizEdits.StoreAsync(slide.Id, deck.Id, item.Quiz);
                    }

                    item.Stored(number, deck.Revision, urls.Deck(deck.Id, deck.Slug, number), LayoutWarnings.For(template, number, slide.Layout));
                    number++;
                }

                await db.SaveChangesAsync();
                await activity.RecordAsync(deck.Id, ActivityEntry.By(actor, ADD_MANY_TOOL, accepted.Count == 1 ? $"added slide {start + 1}" : $"added {accepted.Count} slides from slide {start + 1}"));
                await adopted.CommitAsync(transaction);
                added = new AddSlidesResult(deck.Revision, accepted.Count, prepared.Select(item => item.Result()).ToList());
            }
            catch
            {
                await adopted.FailedAsync();
                throw;
            }
        }

        await events.PublishAsync(new DeckChanged(deckId));
        return added;
    }

    private async Task<PreparedSlide> PrepareAsync(string deckId, ResolvedTemplate template, int partCount, int index, SlideDraft draft, AdoptedPictures adopted)
    {
        try
        {
            SlideChecks.CheckPart(draft.Part, partCount);
            if (draft.Notes is { Length: > SlideChecks.NOTES_MAX_LENGTH })
            {
                throw new BadRequestException($"notes: at most {SlideChecks.NOTES_MAX_LENGTH} characters");
            }

            var timer = SlideTimerRules.Read(draft.Timer);
            var (definition, result) = await SlideChecks.ReportAsync(drafts.Over(images), deckId, template, draft.Layout, draft.Slots, draft.Surface, timer: timer.Timer);
            var errors = result.Errors.Concat(TimerErrors(draft.Layout, timer)).ToList();
            if (errors.Count > 0)
            {
                return new PreparedSlide(index, draft, 0, result.Regions, QuizDrafts.WithSlotErrors(null, draft.Layout, draft.Slots, draft.Quiz, errors));
            }

            var pollSettings = ResolvePoll(draft.Layout, draft.Slots, draft.Poll);
            var quiz = QuizDrafts.ForNewSlide(draft.Layout, draft.Slots, draft.Quiz);
            // After every other check of this slide, so a refused slide leaves the drafts it names.
            adopted.Add(await drafts.AdoptAsync(deckId, draft.Layout, draft.Slots, CancellationToken.None));
            return new PreparedSlide(index, draft, SlideSteps.Count(definition, draft.Slots), result.Regions, poll: pollSettings, quiz: quiz, timer: timer.Timer);
        }
        catch (BadRequestException exception)
        {
            return new PreparedSlide(index, draft, 0, [], exception.Message);
        }
    }

    // What is wrong with the timer argument itself, beyond what the slide check says: the reading's errors, else that a
    // timer slide would end up without one. Never both, so a timer that was sent and refused is not also called missing.
    public static IReadOnlyList<string> TimerErrors(string layout, SlideTimerReading reading)
        => reading.Errors.Count == 0 && SlideTimerRules.Missing(layout, reading.Timer) is { } missing ? [missing] : reading.Errors;

    // The settings a poll or question slide is stored with. A poll object on any other layout is refused. A choice poll with
    // fewer than 2 options, or an open question that still has options, is refused before the slide is written.
    private static PollSettings? ResolvePoll(string layout, JsonElement slots, JsonElement? poll)
    {
        if (QuestionTypes.Find(layout) is { } type)
        {
            return PollDrafts.QuestionSettings(poll, type, slots);
        }

        if (poll is not null && layout != PollRows.LAYOUT)
        {
            throw new BadRequestException("poll: only on a poll slide");
        }

        if (layout != PollRows.LAYOUT)
        {
            return null;
        }

        var count = PollDrafts.OptionCount(slots);
        return poll is null ? PollSettingsCommands.Apply(PollSettings.Default, count) : PollDrafts.Settings(poll.Value, count);
    }

    // The 0-based position for a 1-based number, which may be one past the last slide.
    private static int Position(int? number, int count)
    {
        if (number == null)
        {
            return count;
        }
        if (number < 1 || number > count + 1)
        {
            throw new BadRequestException($"position: must be between 1 and {count + 1}");
        }
        return number.Value - 1;
    }

    private sealed class PreparedSlide
    {
        private readonly int index;
        private readonly int steps;
        private readonly IReadOnlyList<FitRegion> fit;
        private readonly string? error;
        private int? slide;
        private long? revision;
        private string? url;
        private IReadOnlyList<string> warnings = [];

        public PreparedSlide(int index, SlideDraft draft, int steps, IReadOnlyList<FitRegion> fit, string? error = null, PollSettings? poll = null, QuizSettings? quiz = null, SlideTimer? timer = null)
        {
            this.index = index;
            Draft = draft;
            this.steps = steps;
            this.fit = fit;
            this.error = error;
            Poll = poll;
            Quiz = quiz;
            Timer = timer;
        }

        public SlideDraft Draft { get; }

        public PollSettings? Poll { get; }

        public QuizSettings? Quiz { get; }

        public SlideTimer? Timer { get; }

        public string? Error => error;

        public int Steps => steps;

        public void Stored(int number, long storedRevision, string storedUrl, IReadOnlyList<string> storedWarnings)
        {
            slide = number;
            revision = storedRevision;
            url = storedUrl;
            warnings = storedWarnings;
        }

        public AddSlidesItemResult Result() => new(
            index,
            error is null,
            slide,
            error is null ? steps : null,
            revision,
            url,
            warnings,
            error,
            fit,
            slide is null ? null : Poll,
            slide is null ? null : Quiz);
    }
}
