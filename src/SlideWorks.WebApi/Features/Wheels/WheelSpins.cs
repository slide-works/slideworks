using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Slides.Layouts;
using SlideWorks.Core.Wheels;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Wheels.Contracts;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Realtime.Presenting;

namespace SlideWorks.WebApi.Features.Wheels;

// The player's spin with no talk running (SW-623 C6): the slide is read, the server picks, and nothing is kept.
[RegisterPerRequest(For = typeof(IWheelSpins))]
public class WheelSpins(AppDbContext db, IWheelDraw draw, TimeProvider clock) : IWheelSpins
{
    public const string NO_WHEEL = "That wheel is no longer in this deck";

    public const string TOO_MANY_INDEXES = "off and picked hold 5,000 indexes at most";

    public const string NOT_AN_ENTRY = "Every name in before must be text no longer than an entry";

    private const int BEFORE_KEPT = 4;

    public async Task<PresentationWheel> SpinAsync(string deckId, string key, WheelSoFar soFar)
    {
        Check(soFar);
        var facts = await FactsAsync(deckId, key);
        var held = WheelRules.Match(StateOf(soFar, facts), facts);
        // The last pick is on the wheel until the next spin, so a body that also has it off is wrong about that.
        var state = held with { Off = [.. held.Off.Where(mark => mark.Index != held.Last?.Index)] };
        var result = WheelRules.Apply(state, facts, WheelCommand.Spin, index: null, spinning: false, draw);
        var now = clock.GetUtcNow();
        return PresentationWheel.From(
            key, result.State, result.Changed ? now.ToUnixTimeMilliseconds() : null, TimeSpan.Zero, now);
    }

    private static void Check(WheelSoFar soFar)
    {
        if (soFar.Off.Count > WheelSoFar.MOST_INDEXES || soFar.Picked.Count > WheelSoFar.MOST_INDEXES)
        {
            throw new BadRequestException(TOO_MANY_INDEXES);
        }
        if (!soFar.Before.All(name => name is not null && WheelLayout.FitsEntry(name)))
        {
            throw new BadRequestException(NOT_AN_ENTRY);
        }
    }

    private async Task<WheelFacts> FactsAsync(string deckId, string key)
    {
        var slideId = DeckWheel.SlideOf(key) ?? throw new NotFoundException(NO_WHEEL);
        var slide = await db.Slides.AsNoTracking()
            .Where(s => s.Id == slideId && s.DeckId == deckId && s.DeletedAt == null)
            .Select(s => new { s.Layout, s.SlotsJson })
            .SingleOrDefaultAsync();
        var wheel = slide is null ? null : DeckWheel.Read(slideId, slide.Layout, slide.SlotsJson);
        if (wheel is null)
        {
            throw new NotFoundException(NO_WHEEL);
        }
        using var slots = JsonDocument.Parse(slide!.SlotsJson);
        return DeckWheel.KeyOf(slideId, slots.RootElement) == key ? wheel.Facts : throw new NotFoundException(NO_WHEEL);
    }

    // Indexes outside the list and repeated ones are dropped.
    private static WheelState StateOf(WheelSoFar soFar, WheelFacts facts)
    {
        var picked = soFar.Picked.ToHashSet();
        var off = soFar.Off
            .Distinct()
            .Where(index => index >= 0 && index < facts.Entries.Count)
            .Order()
            .Select(index => new WheelMark(index, facts.Entries[index], picked.Contains(index)));
        return new WheelState(
            facts.Entries.Count, [.. off], soFar.Last, facts.Keeps, [.. soFar.Before.Take(BEFORE_KEPT)], 0);
    }
}
