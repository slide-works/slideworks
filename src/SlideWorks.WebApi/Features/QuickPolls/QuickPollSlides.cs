using System.Text.Json;
using System.Text.Json.Nodes;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Polls;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Activity;
using SlideWorks.WebApi.Features.Polls.Data;
using SlideWorks.WebApi.Features.QuickPolls.Contracts;
using SlideWorks.WebApi.Features.QuickPolls.Data;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;
using PollWrites = SlideWorks.WebApi.Features.Polls.Polls;

namespace SlideWorks.WebApi.Features.QuickPolls;

// Makes the slide of one quick poll (C9): right after the slide it was asked on, with its texts, range and results setting,
// opening on arrival. The slide, its id on the row and the cleared request are one write, under deck:<id> then poll:<id>,
// where the row is read again: two saves at once make one slide. Per request.
[RegisterPerRequest]
public class QuickPollSlides(
    AppDbContext db,
    SlideCommands slides,
    QuickPollViews views,
    QuickPollRows rows,
    IActivityLog activity,
    ICurrentActor actor)
{
    // waiting: a save marked during the talk, added now that it has ended. It adds only while the mark is there. A save
    // asked for now (not waiting) is refused already_saved when the poll has a slide or waits for one.
    public async Task AddAsync(string deckId, QuickPoll quick, string question, bool waiting)
    {
        var content = JsonNode.Parse(quick.SlotsJson)!.AsObject();
        content["question"] = question;
        var settings = await SettingsAsync(quick);
        var part = await db.Slides.Where(s => s.Id == quick.AskedOnSlideId && s.DeletedAt == null).Select(s => s.Part).SingleOrDefaultAsync();
        var request = new AddSlideRequest(deckId, quick.Layout, JsonSerializer.SerializeToElement(content), part, Position: null, Notes: null, Poll: settings);

        QuickPoll? stored = null;
        var number = 0;
        await slides.AddPlacedAsync(
            request,
            async () =>
            {
                await db.LockAsync(PollWrites.DeckLock(deckId));
                stored = await rows.FindAsync(deckId, quick.Id) ?? throw new NotFoundException(QuickPollRefusals.NOT_FOUND);
                var saved = await views.SavedAsync(stored);
                if (waiting && (stored.SaveRequestedAt == null || saved == QuickSaved.Slide))
                {
                    return null;
                }
                if (!waiting && saved != QuickSaved.None)
                {
                    throw new ConflictException(QuickPollRefusals.ALREADY_SAVED);
                }
                number = await PositionAsync(stored);
                return number;
            },
            async slideId =>
            {
                stored!.SavedSlideId = slideId;
                stored.SaveRequestedAt = null;
                stored.SaveQuestion = null;
                await db.SaveChangesAsync();
                await activity.RecordAsync(deckId, ActivityEntry.By(actor, tool: null, $"saved a quick poll as slide {number}"));
            });
    }

    // A word cloud or short text has no poll, and its slide no settings: its round opens on arrival.
    private async Task<JsonElement?> SettingsAsync(QuickPoll quick)
    {
        if (quick.PollId is not { } pollId)
        {
            return null;
        }
        var results = await db.Polls.Where(p => p.Id == pollId).Select(p => p.Results).SingleAsync();
        return quick.Layout == PollRows.LAYOUT
            ? JsonSerializer.SerializeToElement(new { pick = PollPick.One, results, opens = PollOpens.OnArrival }, JsonSerializerOptions.Web)
            : JsonSerializer.SerializeToElement(new { results, opens = PollOpens.OnArrival }, JsonSerializerOptions.Web);
    }

    // The 1-based position of the new slide: after the asked-on slide, or at its asked number when it is gone, no further
    // than the end. It goes behind the slides of polls asked earlier on that slide, also ones that other slides have since
    // come between, so they keep the order they were asked in.
    private async Task<int> PositionAsync(QuickPoll quick)
    {
        var deck = await db.Slides.AsNoTracking()
            .Where(s => s.DeckId == quick.DeckId && s.DeletedAt == null)
            .OrderBy(s => s.Position)
            .Select(s => s.Id)
            .ToListAsync();
        var siblings = await db.QuickPolls.AsNoTracking()
            .Where(q => q.DeckId == quick.DeckId && q.AskedOnSlideId == quick.AskedOnSlideId && q.SavedSlideId != null)
            .Select(q => new { q.StartedAt, q.SavedSlideId })
            .ToListAsync();
        var earlier = siblings.Where(q => q.StartedAt < quick.StartedAt).Select(q => q.SavedSlideId!.Value).ToHashSet();
        var askedOn = deck.IndexOf(quick.AskedOnSlideId);
        var index = askedOn >= 0 ? askedOn + 1 : Math.Min(quick.AskedOnNumber - 1, deck.Count);
        return Math.Max(index, deck.FindLastIndex(earlier.Contains) + 1) + 1;
    }
}
