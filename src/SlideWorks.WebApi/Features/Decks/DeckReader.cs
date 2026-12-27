using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Look;
using SlideWorks.Core.Qa;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks.Mcp;
using SlideWorks.WebApi.Features.Decks.Views;
using SlideWorks.WebApi.Features.Live;
using SlideWorks.WebApi.Features.Look;
using SlideWorks.WebApi.Features.Qa.Data;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Features.TeamDirectory;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Features.Translations;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Decks;

// The two reads every screen and tool builds on (K5): the play view for viewers and get_deck for the owner's agent.
// Deleted slides are never returned.
[RegisterPerRequest]
public class DeckReader(
    AppDbContext db,
    ICurrentActor actor,
    IDeckAccess access,
    IPublicUrls urls,
    JoinViews joinViews,
    IDeckLooks looks,
    ITemplates templates,
    QaRows qa,
    IDeckTranslations translations,
    TranslationsSummary translationsSummary,
    TranslationMerge merge,
    IGroupMembership membership)
{
    public const string NOT_FOUND = "Deck not found";

    // The play view, in the language when one is given (K8): each slide's slots merged through TranslationMerge.For. A language
    // that is unknown, not offered or the primary, or translations off, gives the primary slots with no error.
    public async Task<DeckPlayView> GetPlayAsync(string deckId, string? language = null)
    {
        if (!await access.CanViewAsync(deckId, actor))
        {
            throw new NotFoundException(NOT_FOUND);
        }
        var deck = await LoadDeckAsync(deckId);
        var isOwner = await access.CanPresentAsync(deckId, actor);
        return await PlayAsync(deck, isOwner, !isOwner && await IsSharedWithMeAsync(deck), language);
    }

    // The deck's picture: one slide, for anyone who may open the deck. The phone remote asks for a talk's current slide;
    // with none, or a number the deck doesn't have, it is the first.
    public async Task<DeckCoverView> GetCoverAsync(string deckId, int? number = null)
    {
        if (!await access.CanViewAsync(deckId, actor))
        {
            throw new NotFoundException(NOT_FOUND);
        }
        var deck = await LoadDeckAsync(deckId);
        var template = await templates.ForDeckAsync(deck, CancellationToken.None);
        var live = db.Slides.AsNoTracking().Where(s => s.DeckId == deckId && s.DeletedAt == null).OrderBy(s => s.Position);
        var asked = number is null ? null : await live.FirstOrDefaultAsync(s => s.Position == number - 1);
        var shown = asked ?? await live.FirstOrDefaultAsync();
        // Only a divider lists the deep dives, so no other slide's picture carries them.
        List<Slide> deepDives = shown?.Layout == "divider"
            ? await live.Where(s => s.DeepDive && s.Id != shown.Id).ToListAsync()
            : [];
        return new DeckCoverView(
            deck.Title,
            deck.Author,
            DeckParts.Read(deck),
            looks.Of(deck, template),
            await live.CountAsync(),
            shown is null ? null : DeckPlaySlide.From(shown, template),
            [.. deepDives.Select(slide => DeckPlaySlide.From(slide, template))]);
    }

    // For the render API (behind a render token) and the card cache only (L9): the play view with the deck's revision
    // and sharing, and no access check. An unknown deck is 404 "Deck not found". Only the render page passes a language (K9);
    // the card, print and PDF stay on the primary.
    public async Task<DeckForRender> ReadForRenderAsync(string deckId, string? language = null)
    {
        var deck = await db.Decks.AsNoTracking().SingleOrDefaultAsync(d => d.Id == deckId) ?? throw new NotFoundException(NOT_FOUND);
        return new DeckForRender(await PlayAsync(deck, isOwner: false, sharedWithMe: false, language), deck.Subtitle, deck.Revision, deck.Sharing);
    }

    // The owner or a person with write (C5), or an agent acting for either: the slides carry notes and revisions. While
    // translations are on, the deck carries its translations summary (SW-883 K4). With a language of the deck's list, each slide
    // also lists its lines with their state in it; the primary language reads as no language. Any other language is refused.
    public async Task<object> GetForEditorAsync(string deckId, bool summary = false, string? language = null)
    {
        if (!await access.CanEditAsync(deckId, actor))
        {
            throw new NotFoundException(NOT_FOUND);
        }
        var deck = await LoadDeckAsync(deckId);
        var translationSettings = await translations.ForDeckAsync(deckId);
        var translated = RequestedLanguage.For(translationSettings, language);
        var slides = await LiveSlidesAsync(deckId);
        var template = await templates.ForDeckAsync(deck, CancellationToken.None);
        var url = urls.Deck(deck.Id, deck.Slug);
        var settings = await qa.SettingsAsync(deckId);
        var reactions = await ReactionsAsync(slides);
        var translationsView = translationSettings.Enabled ? await translationsSummary.ForDeckAsync(deckId) : null;
        IReadOnlyList<LineView>? LinesOf(Slide slide) =>
            translated is null ? null : TranslationMerge.For(slide, template, translationSettings, translated).Lines;
        return summary
            ? GetDeckSummary.From(deck, slides, template, url, settings, reactions, translationsView, LinesOf)
            : GetDeckResult.From(deck, slides, template, url, settings, reactions, translationsView, LinesOf);
    }

    // Each session's reaction totals per slide of this deck, newest session first. The totals are rows of the Q&A feature,
    // read here as counts only.
    private async Task<IReadOnlyList<GetDeckReactionSession>> ReactionsAsync(IReadOnlyList<Slide> slides)
    {
        var numbers = slides.ToDictionary(s => s.Id, s => s.Position + 1);
        var ids = numbers.Keys.ToList();
        var totals = await db.ReactionTotals.AsNoTracking().Where(t => ids.Contains(t.SlideId)).ToListAsync();
        var sessionIds = totals.Select(t => t.SessionId).Distinct().ToList();
        var starts = await db.AudienceSessions.AsNoTracking().Where(s => sessionIds.Contains(s.Id)).Select(s => new { s.Id, s.StartedAt }).ToListAsync();
        return [.. starts.OrderByDescending(s => s.StartedAt).Select(session => new GetDeckReactionSession(
            session.StartedAt,
            [.. totals.Where(t => t.SessionId == session.Id).GroupBy(t => numbers[t.SlideId]).OrderBy(g => g.Key).Select(g => new GetDeckReactionSlide(g.Key, CountsOf(g)))]))];
    }

    private static ReactionCounts CountsOf(IEnumerable<ReactionTotal> totals)
    {
        var count = (ReactionEmoji emoji) => totals.Where(t => t.Emoji == emoji).Sum(t => t.Count);
        return new ReactionCounts(count(ReactionEmoji.ThumbsUp), count(ReactionEmoji.Heart), count(ReactionEmoji.Laugh), count(ReactionEmoji.Wow), count(ReactionEmoji.Clap));
    }

    private async Task<DeckPlayView> PlayAsync(Deck deck, bool isOwner, bool sharedWithMe, string? language)
    {
        if (language is null)
        {
            var template = await templates.ForDeckAsync(deck, CancellationToken.None);
            return DeckPlayView.From(deck, await LiveSlidesAsync(deck.Id), template, looks.Of(deck, template), await joinViews.ForAsync(deck), isOwner, sharedWithMe);
        }

        var snapshot = await merge.LoadAsync(deck.Id);
        var slides = snapshot.Slides.Select(slide => DeckPlaySlide.From(slide, snapshot.Template, TranslationMerge.For(slide, snapshot.Template, snapshot.Settings, language).Slots));
        return DeckPlayView.From(deck, slides, looks.Of(deck, snapshot.Template), await joinViews.ForAsync(deck), isOwner, sharedWithMe);
    }

    // The rule behind Shared with you on the Decks page (DeckQueries): a person named on a deck that isn't private, or on a
    // team it is shared with, whether it is shared by name or by link. The caller has already ruled out people who may present it, its owner among them.
    private async Task<bool> IsSharedWithMeAsync(Deck deck)
    {
        if (actor.Kind != ActorKind.Person || actor.Email is null || deck.Sharing == DeckSharing.Private)
        {
            return false;
        }
        var email = ViewerEmails.Normalize(actor.Email);
        var teams = membership.GroupIdsOf(email);
        return await db.DeckViewers.AnyAsync(v => v.DeckId == deck.Id && v.Email == email)
            || await db.DeckGroupGrants.AnyAsync(g => g.DeckId == deck.Id && g.RemovedAt == null && teams.Contains(g.GroupId));
    }

    private Task<Deck> LoadDeckAsync(string deckId) => db.RequireDeckAsync(deckId, tracking: false);

    private Task<List<Slide>> LiveSlidesAsync(string deckId)
        => db.Slides.AsNoTracking()
            .Where(s => s.DeckId == deckId && s.DeletedAt == null)
            .OrderBy(s => s.Position)
            .ToListAsync();
}
