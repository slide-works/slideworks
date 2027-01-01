using System.Text.Json;
using Agoda.IoC.Core;
using SlideWorks.Core;
using SlideWorks.Core.Join;
using SlideWorks.Core.Rendering;
using SlideWorks.Core.Slides;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Decks.Views;
using SlideWorks.WebApi.Features.Join.Views;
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
    TemplateLooks looks,
    IJoinUrls joinUrls)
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
        var title = CheckDeck(drafts.Count, request.Title);
        var template = await templates.FindAsync(templateRef, version == 0 ? null : version, ct)
            ?? throw new NotFoundException(NOT_FOUND);

        var (slides, refused) = await CheckSlidesAsync(template, request.Images ?? [], drafts);

        var join = new JoinView(JOIN_CODE, JoinCodes.Display(JOIN_CODE), joinUrls.JoinUrl(JOIN_CODE), joinUrls.HostLabel(), Live: false);
        // No real deck exists for a preview, so there is no CanCommentAsync answer to give; CanComment is always false here.
        return new DraftResult(new DeckPlayView(DRAFT_ID, DRAFT_ID, title, null, [], looks.Of(template), join, false, slides, CanComment: false), refused);
    }

    // The rules for the slides as a whole. It answers the title, trimmed as a deck's is.
    public static string CheckDeck(int slides, string? title)
    {
        if (slides is 0 or > MAX_SLIDES)
        {
            throw new BadRequestException(slides == 0 ? "slides: at least 1" : $"slides: at most {MAX_SLIDES}");
        }
        return DeckCommands.Required("title", title, DeckCommands.TITLE_MAX_LENGTH);
    }

    // Each slide checked against the template, needing no token: the ones that fit, dressed to be drawn, and the others
    // with why. images are the names an image slot may use.
    public static async Task<(IReadOnlyList<DeckPlaySlide> Slides, IReadOnlyList<DraftRefusal> Refused)> CheckSlidesAsync(
        ResolvedTemplate template, IReadOnlyList<string> images, IReadOnlyList<DraftSlideRequest?> drafts)
    {
        var slides = new List<DeckPlaySlide>();
        var refused = new List<DraftRefusal>();
        foreach (var (draft, index) in drafts.Select((draft, index) => (draft, index)))
        {
            var number = index + 1;
            var layout = draft?.Layout ?? "";
            try
            {
                slides.Add(await DrawSlideAsync(template, images, number, layout, draft));
            }
            catch (BadRequestException error)
            {
                refused.Add(new DraftRefusal(number, layout, error.Message));
            }
        }

        return (slides, refused);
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
        var timer = SlideTimerRules.Read(draft.Timer);
        var (definition, result) = await SlideChecks.ReportAsync(images, DRAFT_ID, template, layout, images.WithIds(draft.Slots), surface, timer: timer.Timer);
        var errors = result.Errors.Concat(SlideCommands.TimerErrors(layout, timer)).ToList();
        if (errors.Count > 0)
        {
            throw new BadRequestException(images.Error(string.Join("; ", errors)));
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
            TimerJson = SlideJson.ForStorage(timer.Timer),
        };
        var drawn = DeckPlaySlide.From(slide, template, slots);
        // The timer layout's label is its headline, which is in these slots and not on the row. There is no slide id to
        // make a timer's or a wheel's key of.
        var timed = SlideTimerView.Of(slide, slots) is { } view ? drawn with { Timer = view with { Key = "" } } : drawn;
        return SlideWheelView.Of(slide, slots) is { } wheel ? timed with { Wheel = wheel with { Key = "" } } : timed;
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
}
