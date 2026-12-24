using System.Text.Json;
using Agoda.IoC.Core;
using ModelContextProtocol.Protocol;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Features.Pages;
using SlideWorks.WebApi.Features.Pages.Mcp;
using SlideWorks.WebApi.Features.Pages.Views;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Features.Templates;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Features.Previews.Mcp;

// The work of one try_page call with server previews on. Without slides it answers the steps. With them it checks every
// slide, draws the ones that fit into the person's preview of the page, and answers the pictures.
[RegisterPerRequest]
public class TryPageDrawing(
    IPageQueries pages,
    TemplatePicks picks,
    IPreviews previews,
    IServerDraws draws,
    ICurrentActor actor,
    IPublicUrls urls,
    TimeProvider time)
{
    // The preview's key and name for text that has no saved page.
    private const string NEW_KEY = "new";
    private const string NEW_NAME = "New page";

    // How long a preview is kept after a run.
    private static readonly TimeSpan KEPT_FOR = TimeSpan.FromHours(24);

    public async Task<CallToolResult> CallAsync(
        string? page, string? text, string? templateRef, string? title, JsonElement[]? slides, CancellationToken ct)
    {
        var clock = new CallClock(time);
        var target = await TryPageTarget.FindAsync(pages, actor, page, text);
        if (target.Candidates is { } candidates)
        {
            return McpToolErrors.WithText(PageTarget.AmbiguousText(page!, "try_page", candidates), new TryPageResult(Candidates: candidates));
        }

        var view = target.Page;
        var template = await picks.PickAsync(templateRef, ct);
        return slides is null
            ? await StepsAsync(view, text, template, ct)
            : await DrawAsync(view, template, title, slides, clock, ct);
    }

    private async Task<CallToolResult> StepsAsync(PageEditorView? view, string? text, ResolvedTemplate template, CancellationToken ct)
    {
        var preview = await OpenAsync(view, ct);
        var steps = TryPageDrawBrief.Steps(template.Ref, preview.UploadUrl, view?.Files.Count > 0);
        var result = new TryPageStepsResult(
            view is null ? null : SummaryOf(view),
            steps,
            new TryPageTemplate(template.Ref, template.Template.Label),
            preview.UploadUrl,
            view is null || view.Files.Count == 0 ? null : PageFileEntry.ListFrom(view.ShortName, view.Files));
        return McpToolErrors.WithText(TryPageDrawBrief.From(view, text, template, steps), result);
    }

    private async Task<CallToolResult> DrawAsync(
        PageEditorView? view, ResolvedTemplate template, string? title, JsonElement[] slides, CallClock clock, CancellationToken ct)
    {
        var sent = await SentPageSlides.CheckAsync(template, title, slides);
        var preview = await OpenAsync(view, ct);
        var missing = sent.Images.Count == 0
            ? []
            : await previews.MissingImagesAsync(preview.Id, sent.Images, ct);
        var checkedSlides = sent.Refusing(missing);

        ct.ThrowIfCancellationRequested();
        // Not the call's token: a run that was started but never answered could not be ended.
        var run = await previews.StartAsync(
            preview.Id,
            new PreviewSlides(sent.Title, template.Ref, template.Version ?? 0, template.Template.Label, sent.Json, checkedSlides),
            CancellationToken.None);
        var drawn = await new PageSlidesRun(previews, draws, run, clock).DrawAsync(ct);

        var pictures = drawn.Replaced ? [] : await previews.PicturesAsync(run, ct);
        var done = run.Kept.Count + drawn.Drawn.Count;
        // No picture of slides that were drawn or kept: a newer run has taken the preview over.
        var replaced = drawn.Replaced || (pictures.Count == 0 && done > 0);

        var refused = checkedSlides
            .Where(slide => slide.Refusal is not null)
            .Select(slide => new TryPageRefusedSlide(slide.Number, slide.Layout, slide.Refusal!))
            .Concat(drawn.Failed.Select(failed => new TryPageRefusedSlide(failed.Key, checkedSlides[failed.Key - 1].Layout, failed.Value)))
            .OrderBy(slide => slide.Number)
            .ToList();
        var notDrawn = run.ToDraw.Except(drawn.Drawn).Except(drawn.Failed.Keys).Order().ToList();
        var attached = pictures.Select(picture => picture.Number).ToList();
        var result = new TryPageDrawResult(
            view is null ? null : SummaryOf(view),
            new TryPageTemplate(template.Ref, template.Template.Label),
            $"{urls.Base}/previews/{preview.Id}",
            slides.Length,
            attached,
            refused,
            notDrawn,
            SlideFinding.Sorted(pictures.SelectMany(picture => picture.Findings)),
            (int)KEPT_FOR.TotalSeconds,
            TryPageNext.From(replaced, drawn.Stop, attached, notDrawn, refused.Count));

        var answer = McpToolErrors.WithImages(result, [.. pictures.Select(picture => picture.Png)]);
        answer.IsError = done == 0;
        return answer;
    }

    private Task<PreviewRef> OpenAsync(PageEditorView? view, CancellationToken ct)
        => previews.OpenAsync(actor, view?.Id ?? NEW_KEY, view?.Name ?? NEW_NAME, ct);

    private static PageTrySummary SummaryOf(PageEditorView view)
        => new(view.Id, view.ShortName, view.Name, view.Visibility, view.Source, view.Owner, view.Revision, view.Text.Length);
}
