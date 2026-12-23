using System.Text.Json;
using Agoda.IoC.Core;
using SlideWorks.Core;
using SlideWorks.Core.Join;
using SlideWorks.Core.Look;
using SlideWorks.Core.Rendering;
using SlideWorks.Core.Slides;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Decks.Views;
using SlideWorks.WebApi.Features.Join.Views;
using SlideWorks.WebApi.Features.Look.Views;
using SlideWorks.WebApi.Features.Slides;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Render.Draft;

// The slides of a local preview, checked and dressed in their template for the draft page (C3). Nothing is read about any
// deck, and nothing is written to the database, the blob store or a log.
[RegisterPerRequest]
public class DraftRenders(
    IRenderTokens tokens,
    ITemplates templates,
    IPaletteCatalogue palettes,
    IDeckLooks looks,
    IJoinUrls joinUrls,
    TimeProvider clock)
{
    public const string NOT_FOUND = "Preview not found";
    public const int MAX_SLIDES = 60;
    public const int MAX_BYTES = 2 * 1024 * 1024;

    private const string DRAFT_ID = "draft";
    // A preview has no live talk behind it, so its join slide shows a code nobody can use.
    private const string JOIN_CODE = "000000";

    public async Task<DraftResult> DrawAsync(DraftRequest request, string? token, CancellationToken ct)
    {
        if (request is not { Template: { } templateRef, Version: { } version }
            || !tokens.Validate(token, DraftSubject.Of(templateRef, version), RenderPurpose.Draft))
        {
            throw new NotFoundException(NOT_FOUND);
        }
        var drafts = request.Slides ?? [];
        if (drafts.Count is 0 or > MAX_SLIDES)
        {
            throw new BadRequestException(drafts.Count == 0 ? "slides: at least 1" : $"slides: at most {MAX_SLIDES}");
        }
        var title = DeckCommands.Required("title", request.Title, DeckCommands.TITLE_MAX_LENGTH);
        var template = await templates.FindAsync(templateRef, version == 0 ? null : version, ct)
            ?? throw new NotFoundException(NOT_FOUND);

        var slides = new List<DeckPlaySlide>();
        var refused = new List<DraftRefusal>();
        foreach (var (draft, index) in drafts.Select((draft, index) => (draft, index)))
        {
            var number = index + 1;
            var layout = draft?.Layout ?? "";
            try
            {
                slides.Add(await DrawSlideAsync(template, request.Images ?? [], number, layout, draft));
            }
            catch (BadRequestException error)
            {
                refused.Add(new DraftRefusal(number, layout, error.Message));
            }
        }

        var join = new JoinView(JOIN_CODE, JoinCodes.Display(JOIN_CODE), joinUrls.JoinUrl(JOIN_CODE), joinUrls.HostLabel(), Live: false);
        return new DraftResult(new DeckPlayView(DRAFT_ID, DRAFT_ID, title, null, [], LookOf(template), join, false, slides), refused);
    }

    private static async Task<DeckPlaySlide> DrawSlideAsync(
        ResolvedTemplate template, IReadOnlyList<string> names, int number, string layout, DraftSlideRequest? draft)
    {
        if (draft is null)
        {
            throw new BadRequestException("slide: must be an object");
        }
        if (draft.Notes is { Length: > SlideChecks.NOTES_MAX_LENGTH })
        {
            throw new BadRequestException($"notes: at most {SlideChecks.NOTES_MAX_LENGTH} characters");
        }

        var images = new DraftImages(names);
        var surface = SurfaceOf(draft.Surface);
        var (definition, result) = await SlideChecks.ReportAsync(images, DRAFT_ID, template, layout, images.WithIds(draft.Slots), surface);
        if (!result.IsValid)
        {
            throw new BadRequestException(images.Error(result.Error));
        }

        using var stored = JsonDocument.Parse(SlideJson.ForStorage(draft.Slots));
        var slots = stored.RootElement.Clone();
        var slide = new Slide
        {
            Id = Guid.Empty,
            DeckId = DRAFT_ID,
            Position = number - 1,
            Layout = layout,
            SlotsJson = "{}",
            Steps = SlideSteps.Count(definition, slots),
            DeepDive = draft.DeepDive ?? false,
            Surface = SlideChecks.SurfaceToStore(template, layout, surface),
        };
        return DeckPlaySlide.From(slide, template, slots);
    }

    // A lone surrogate can't be read as a string, which would fail the whole request instead of this one slide.
    private static string? SurfaceOf(JsonElement? given)
    {
        try
        {
            return SlideChecks.SurfaceWord(given);
        }
        catch (InvalidOperationException)
        {
            throw new BadRequestException("surface: text is not valid UTF-16");
        }
    }

    // The look a deck made now on this template would have, from a deck that is never stored.
    private LookView LookOf(ResolvedTemplate template)
    {
        var catalogues = ResolvedCatalogues.For(palettes, template);
        var resolved = new LookRules(catalogues.Templates, catalogues.Palettes).Resolve(template.Ref, null);
        if (resolved.Error is not null)
        {
            throw new BadRequestException(resolved.Error);
        }
        var deck = new Deck
        {
            Id = DRAFT_ID,
            Slug = DRAFT_ID,
            Title = DRAFT_ID,
            PartsJson = "[]",
            Template = template.Ref,
            TemplateVersion = template.Version,
            Palette = resolved.Palette!.Name,
            Draft = resolved.Template!.Chrome.Draft,
            UpdatedAt = clock.GetUtcNow(),
        };
        return looks.Of(deck, template);
    }
}
