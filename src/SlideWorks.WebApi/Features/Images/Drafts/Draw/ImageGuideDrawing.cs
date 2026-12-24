using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Agoda.IoC.Core;
using ModelContextProtocol.Protocol;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Features.Images.Mcp;
using SlideWorks.WebApi.Features.Previews;
using SlideWorks.WebApi.Features.Previews.Store;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Mcp;
using SlideWorks.WebApi.Infrastructure.Rendering;
using SlideWorks.WebApi.Infrastructure.Rendering.Queue;

namespace SlideWorks.WebApi.Features.Images.Drafts.Draw;

// The work of one image_guide call with server previews on. Without a picture it answers the guide, with a kind also the
// address for screenshot files. With one it has the server draw it, keeps it as a draft and answers it. Nothing is logged.
[RegisterPerRequest]
public class ImageGuideDrawing(
    PictureGuides guides,
    IPreviews previews,
    IServerDraws draws,
    PictureDraftWriter drafts,
    ICurrentActor actor,
    TimeProvider time)
{
    private const string BUSY = "The server is busy drawing other previews. Call image_guide again in a minute.";
    private const string UNAVAILABLE = "The server couldn't draw the picture. Tell the person, and don't install a browser.";
    private const string OUT_OF_TIME = "The picture wasn't drawn. Call image_guide again with the same picture.";
    private const string TOO_SLOW = "The picture took too long to draw.";

    // A timeout with less than this left is the call's time running out, not the drawing's own limit.
    private static readonly TimeSpan SPENT = TimeSpan.FromSeconds(1);

    private static readonly JsonSerializerOptions LOOK_JSON = new(JsonSerializerDefaults.Web);

    // The picture as it was sent: the default encoder would write every character outside ASCII as an escape.
    private static readonly JsonSerializerOptions PICTURE_JSON = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public async Task<CallToolResult> CallAsync(string? kind, string? deck, string? template, JsonObject? picture, CancellationToken ct)
    {
        var clock = new CallClock(time);
        if (picture is not null)
        {
            return await DrawAsync(kind, deck, template, picture, clock, ct);
        }
        if (kind is null)
        {
            return McpToolErrors.WithImages(new ImageGuideResult(GuideText.On), []);
        }

        var text = guides.TextOf(kind);
        await guides.FindLookAsync(deck, template, ct);
        var preview = await OpenAsync(ct);
        var result = new ImageGuideUploadResult(
            GuideText.ServerKind(text), preview.UploadUrl, (int)RenderTokens.LifetimeOf(RenderPurpose.PreviewFiles).TotalSeconds);
        return McpToolErrors.WithImages(result, []);
    }

    private async Task<CallToolResult> DrawAsync(
        string? kind, string? deck, string? template, JsonObject picture, CallClock clock, CancellationToken ct)
    {
        var said = picture["kind"] is JsonValue value && value.TryGetValue(out string? text) ? text : null;
        if (kind is not null)
        {
            if (said is not null && said != kind)
            {
                throw new BadRequestException($"kind: the picture says \"{said}\"");
            }
            guides.TextOf(kind);
            picture["kind"] ??= kind;
        }

        var owner = actor.PresenterId ?? throw new NotFoundException(DraftRenders.NOT_FOUND);
        var (resolved, look) = await guides.FindLookAsync(deck, template, ct);
        var names = PictureImageNames.Of(picture);
        if (names.Count > 0)
        {
            var preview = await OpenAsync(ct);
            var missing = await previews.MissingImagesAsync(preview.Id, names, ct);
            if (missing.Count > 0)
            {
                return McpToolErrors.Refusal(NotUploaded(missing));
            }
        }

        var work = new PictureWork(
            owner,
            picture.ToJsonString(PICTURE_JSON),
            resolved.Ref,
            resolved.Version ?? 0,
            JsonSerializer.Serialize(look, LOOK_JSON),
            names);
        RenderedPicture drawn;
        try
        {
            drawn = await draws.RenderPictureAsync(work, clock.Left(), ct);
        }
        catch (RenderingFailedException error)
        {
            // The page's own words.
            return McpToolErrors.Refusal(error.Reason);
        }
        catch (TimeoutException)
        {
            return McpToolErrors.Refusal(clock.Left() >= SPENT ? TOO_SLOW : OUT_OF_TIME);
        }
        catch (DrawBusyException)
        {
            return McpToolErrors.Refusal(BUSY);
        }
        catch (RendererUnavailableException)
        {
            return McpToolErrors.Refusal(UNAVAILABLE);
        }

        var drawnKind = kind ?? said;
        var name = $"{(drawnKind is not null && PictureKinds.Names.Contains(drawnKind, StringComparer.Ordinal) ? drawnKind : "picture")}.png";
        var id = await drafts.AddAsync(owner, name, drawn);
        return McpToolErrors.WithImages(
            new DrawnPictureResult(id, drawn.Width, drawn.Height, (int)PreviewLimits.LIFETIME.TotalSeconds),
            [drawn.Png]);
    }

    private Task<PreviewRef> OpenAsync(CancellationToken ct)
        => previews.OpenAsync(actor, PreviewStore.PICTURES_KEY, pageName: null, ct);

    private static string NotUploaded(IReadOnlyList<string> names)
    {
        var quoted = names.Select(name => $"\"{name}\"").ToList();
        return quoted.Count == 1
            ? $"images: {quoted[0]} wasn't uploaded. Send it to the image address, then call image_guide again."
            : $"images: {string.Join(", ", quoted.Take(quoted.Count - 1))} and {quoted[^1]} weren't uploaded. Send them to the image address, then call image_guide again.";
    }
}
