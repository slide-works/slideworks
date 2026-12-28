using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Agoda.IoC.Core;
using ModelContextProtocol.Protocol;
using SlideWorks.Core.Look.Manifest;
using SlideWorks.WebApi.Features.Templates.Assets;
using SlideWorks.WebApi.Features.Templates.Data;
using SlideWorks.WebApi.Features.Templates.Layouts;
using SlideWorks.WebApi.Features.Templates.Views;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Features.Templates.Mcp;

// The work of one check_layout call. A layout of the draft is read as the review page reads it; a document goes through
// the upload's own check and is never stored. Either way it is drawn in the draft's look. It reports and never approves:
// an approval is still only what a person's own page measured.
[RegisterPerRequest]
public class LayoutChecking(
    ITemplateDrafts drafts,
    ITemplateLayouts layouts,
    AssetChecks checks,
    ICustomLayoutCompiler compiler,
    IServerDraws draws,
    ICurrentActor actor,
    IPublicUrls urls,
    TimeProvider time)
{
    private const string FILE_NAME = "layout.json";

    public async Task<CallToolResult> CheckAsync(string template, string? name, JsonElement? document, CancellationToken ct)
    {
        if (name is null == document is null)
        {
            throw new BadRequestException("layout: give either layout, the name of one in the draft, or document, not both");
        }

        var clock = new CallClock(time);
        var draft = await drafts.GetAsync(actor, template);
        if (document is not { } sent)
        {
            return await MeasureAsync(draft, await StoredAsync(draft.Id, name!, ct), true, clock, ct);
        }

        var (layout, refused) = await CompileAsync(sent, ct);
        return layout is null
            ? McpToolErrors.WithImages(new CheckLayoutResult(draft.Id, null, false, false, false, false, [], [], refused, null, "The upload would refuse this document."), [])
            : await MeasureAsync(draft, layout, false, clock, ct);
    }

    private async Task<TemplateLayout> StoredAsync(string templateId, string name, CancellationToken ct)
    {
        var all = await layouts.ForVersionAsync(templateId, TemplateVersion.DRAFT, ct);
        return all.FirstOrDefault(l => string.Equals(l.Layout.Name, name, StringComparison.Ordinal))
            ?? throw new NotFoundException(all.Count == 0
                ? $"No layout '{name}'. The draft has no custom layouts."
                : $"No layout '{name}'. The draft's custom layouts are: {string.Join(", ", all.Select(l => l.Layout.Name))}.");
    }

    // The document as the upload would store it, or what the upload would refuse it with.
    private async Task<(TemplateLayout? Layout, IReadOnlyList<TemplateRefusalDetail> Refused)> CompileAsync(JsonElement document, CancellationToken ct)
    {
        var bytes = Encoding.UTF8.GetBytes(document.GetRawText());
        if (bytes.Length > TemplateLimits.MAX_LAYOUT_BYTES)
        {
            throw TemplateRefusal.Of(TemplateErrorCodes.FILE_TOO_LARGE, null, ("limit", "800 KB"));
        }

        using var content = new MemoryStream(bytes, writable: false);
        var result = await checks.For(TemplateAssetKind.Layout).CheckAsync(content, FILE_NAME, ct);
        if (!result.Ok)
        {
            return (null, result.Errors);
        }

        var assetId = Convert.ToHexStringLower(SHA256.HashData(bytes))[..TemplateAsset.ID_LENGTH];
        var stored = StoredLayout.Read(result.MetaJson, assetId, compiler);
        return (new TemplateLayout(stored.Layout, assetId, false, [], []), []);
    }

    private async Task<CallToolResult> MeasureAsync(TemplateEditorView draft, TemplateLayout layout, bool uploaded, CallClock clock, CancellationToken ct)
    {
        var name = layout.Layout.Name;
        var unmeasured = new CheckLayoutResult(
            draft.Id, name, uploaded, layout.Approved, false, false, [], [], [], uploaded ? TemplateUrls.Layout(urls, draft.Id, name) : null, null);
        try
        {
            var drawn = await draws.RenderLayoutAsync(new LayoutWork(draft.Id, SubjectOf(draft, layout)), clock.Left(), ct);
            var (findings, notChecked) = drawn.Measurement;
            return McpToolErrors.WithImages(
                unmeasured with { Passed = findings.Count == 0, Measured = true, Findings = findings, NotChecked = notChecked },
                [drawn.Png]);
        }
        catch (Exception error) when (error is RenderingFailedException or RendererUnavailableException or TimeoutException or DrawBusyException)
        {
            return McpToolErrors.WithImages(unmeasured with { Error = Why(error) }, []);
        }
    }

    // Only the engines' own words for a failed drawing are passed on.
    private static string Why(Exception error) => error switch
    {
        RenderingFailedException failed => $"The layout was not measured: {failed.Reason}.",
        TimeoutException => "The layout was not measured: drawing it took too long. Call again.",
        DrawBusyException => "The layout was not measured: the server is busy drawing. Call again in a minute.",
        _ => "The layout was not measured: the server can't draw right now. The review page still checks it.",
    };

    // What the client's LayoutRenderPage reads.
    private static string SubjectOf(TemplateEditorView draft, TemplateLayout layout) => JsonSerializer.Serialize(
        new
        {
            draft = new { manifest = draft.Manifest, assets = draft.Assets.Select(asset => new { asset.AssetId, asset.Url }) },
            review = LayoutReviews.ViewOf(layout),
        },
        JsonSerializerOptions.Web);
}
