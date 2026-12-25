using System.Data;
using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core.Rendering;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Blobs;
using SlideWorks.WebApi.Features.Checks;
using SlideWorks.WebApi.Features.Images;
using SlideWorks.WebApi.Features.Previews.Data;
using SlideWorks.WebApi.Features.Previews.Views;
using SlideWorks.WebApi.Features.Render.Draft;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Identity;
using SlideWorks.WebApi.Infrastructure.Rendering;

namespace SlideWorks.WebApi.Features.Previews.Store;

// IPreviews with server previews on, over the Postgres tables. Each write of a run is one statement conditional on the
// run, so two nodes can't mix runs. A blob is deleted only once no row names it.
[RegisterPerRequest(Concrete = true)]
public sealed class PreviewStore(
    PostgresAppDbContext db,
    PreviewImages images,
    IBlobStore blobs,
    IRenderTokens tokens,
    IPublicUrls urls,
    IDisplayDates dates,
    TimeProvider clock,
    ILogger<PreviewStore> logger) : IPreviews
{
    public const string PICTURES_KEY = "pictures";

    private const string NEW_PAGE_KEY = "new";

    public async Task<PreviewRef> OpenAsync(ICurrentActor actor, string key, string? pageName, CancellationToken ct)
    {
        var owner = actor.PresenterId ?? throw new NotFoundException(DraftRenders.NOT_FOUND);
        var now = clock.GetUtcNow();
        var replaced = new List<string>();
        string id;
        await using (var transaction = await db.Database.BeginTransactionAsync(ct))
        {
            // One statement that makes the row or finds it, and locks it either way.
            var preview = (await db.Previews.FromSql($"""
                INSERT INTO "Previews" ("Id", "OwnerId", "Key", "Run", "State", "CreatedAt", "ExpiresAt")
                VALUES ({PreviewIds.NewPreview()}, {owner}, {key}, 0, {nameof(PreviewState.Empty)}, {now}, {now + PreviewLimits.LIFETIME})
                ON CONFLICT ("OwnerId", "Key") DO UPDATE SET "Key" = EXCLUDED."Key"
                RETURNING *
                """).AsNoTracking().ToListAsync(ct)).Single();
            id = preview.Id;
            if (preview.ExpiresAt <= now)
            {
                replaced = await EmptyAsync(id, ct);
            }
            // The upload address handed out here works for as long as its token.
            var atLeast = now + RenderTokens.LifetimeOf(RenderPurpose.PreviewFiles);
            var expiresAt = preview.ExpiresAt < atLeast ? atLeast : preview.ExpiresAt;
            if (preview.ExpiresAt <= now)
            {
                expiresAt = now + PreviewLimits.LIFETIME;
            }
            await db.Previews.Where(p => p.Id == id).ExecuteUpdateAsync(set => set
                .SetProperty(p => p.PageName, pageName)
                .SetProperty(p => p.ExpiresAt, expiresAt), ct);
            await transaction.CommitAsync(CancellationToken.None);
        }
        await blobs.DeleteLeftoversAsync(replaced, logger);
        return new PreviewRef(id, $"{urls.Base}/api/previews/{id}/files/{tokens.Issue(id, RenderPurpose.PreviewFiles)}");
    }

    public async Task<PreviewRun> StartAsync(string previewId, PreviewSlides slides, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var expiresAt = now + PreviewLimits.LIFETIME;
        var replaced = new List<string>();
        var toDraw = new List<int>();
        var kept = new List<int>();
        int run;
        await using (var transaction = await db.Database.BeginTransactionAsync(ct))
        {
            // First, so the preview's row is locked: another run or an upload waits for this one.
            var started = await db.Previews.Where(p => p.Id == previewId && p.ExpiresAt > now).ExecuteUpdateAsync(set => set
                .SetProperty(p => p.Run, p => p.Run + 1)
                .SetProperty(p => p.Title, slides.Title)
                .SetProperty(p => p.TemplateRef, slides.TemplateRef)
                .SetProperty(p => p.TemplateVersion, slides.TemplateVersion)
                .SetProperty(p => p.TemplateLabel, slides.TemplateLabel)
                .SetProperty(p => p.SlidesJson, slides.SlidesJson)
                .SetProperty(p => p.State, PreviewState.Drawing)
                .SetProperty(p => p.ExpiresAt, expiresAt), ct);
            if (started == 0)
            {
                throw new NotFoundException(DraftRenders.NOT_FOUND);
            }
            var preview = await db.Previews.AsNoTracking().SingleAsync(p => p.Id == previewId, ct);
            run = preview.Run;
            // Locked, so a picture of the run before is either here to be replaced or is refused.
            var before = await db.PreviewSlides.FromSql($"""SELECT * FROM "PreviewSlides" WHERE "PreviewId" = {previewId} FOR UPDATE""")
                .AsNoTracking().ToDictionaryAsync(s => s.Number, ct);
            var hashes = SlideHash.Of(slides, await images.OfAsync(previewId, preview.OwnerId, ct));

            var after = new List<PreviewSlide>();
            foreach (var sent in slides.Slides)
            {
                var hash = hashes[sent.Number - 1];
                var old = before.GetValueOrDefault(sent.Number);
                var keep = sent.Refusal is null && old is { State: PreviewSlideState.Drawn, PictureKey: not null } && old.Hash == hash;
                var state = sent.Refusal is null ? PreviewSlideState.Waiting : PreviewSlideState.Refused;
                after.Add(new PreviewSlide
                {
                    PreviewId = previewId,
                    Number = sent.Number,
                    Run = run,
                    Hash = hash,
                    Layout = sent.Layout,
                    Name = sent.Name,
                    Notes = sent.Notes,
                    State = keep ? PreviewSlideState.Drawn : state,
                    Error = sent.Refusal,
                    FindingsJson = keep ? old!.FindingsJson : null,
                    PictureKey = keep ? old!.PictureKey : null,
                });
                if (keep)
                {
                    kept.Add(sent.Number);
                }
                else if (sent.Refusal is null)
                {
                    toDraw.Add(sent.Number);
                }
            }
            var still = after.Select(s => s.PictureKey).OfType<string>().ToHashSet(StringComparer.Ordinal);
            replaced.AddRange(before.Values.Select(s => s.PictureKey).OfType<string>().Where(key => !still.Contains(key)));

            await db.PreviewSlides.Where(s => s.PreviewId == previewId).ExecuteDeleteAsync(ct);
            db.PreviewSlides.AddRange(after);
            await db.SaveChangesAsync(ct);
            // The next write to these rows is a statement of its own, so the context mustn't keep them.
            after.ForEach(slide => db.Entry(slide).State = EntityState.Detached);
            await transaction.CommitAsync(CancellationToken.None);
        }
        await blobs.DeleteLeftoversAsync(replaced, logger);
        return new PreviewRun(run, toDraw, kept) { PreviewId = previewId };
    }

    public Task<bool> SlideDrawingAsync(PreviewRun run, int number, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        return WriteSlideAsync(run, number, PreviewSlideState.Drawing, null, null, null);
    }

    public async Task<bool> SlideDrawnAsync(PreviewRun run, int number, RenderedSlide drawn, CancellationToken ct)
    {
        var key = PreviewIds.NewSlidePictureKey(run.PreviewId);
        using (var png = new MemoryStream(drawn.Png, writable: false))
        {
            await blobs.PutAsync(key, png, ImageTypes.PNG, ct);
        }
        // Not cancellable: a write given up half way could leave the blob with no row, or delete one a row names.
        var written = await WriteSlideAsync(run, number, PreviewSlideState.Drawn, null, JsonSerializer.Serialize(drawn.Findings), key);
        if (!written)
        {
            await blobs.DeleteLeftoversAsync([key], logger);
        }
        return written;
    }

    public Task<bool> SlideFailedAsync(PreviewRun run, int number, string error, CancellationToken ct)
    {
        ct.ThrowIfCancellationRequested();
        return WriteSlideAsync(run, number, PreviewSlideState.Failed, error, null, null);
    }

    public async Task<bool> EndAsync(PreviewRun run, bool done, CancellationToken ct)
    {
        var state = done ? PreviewState.Done : PreviewState.Stopped;
        var ended = await db.Previews.Where(p => p.Id == run.PreviewId && p.Run == run.Run)
            .ExecuteUpdateAsync(set => set.SetProperty(p => p.State, state), ct);
        if (ended == 0)
        {
            return false;
        }
        if (!done)
        {
            // Nothing is drawing a slide of a stopped run.
            await db.PreviewSlides
                .Where(s => s.PreviewId == run.PreviewId && s.Run == run.Run && s.State == PreviewSlideState.Drawing)
                .ExecuteUpdateAsync(set => set.SetProperty(s => s.State, PreviewSlideState.Waiting), ct);
        }
        return true;
    }

    public async Task<PreviewView> ReadAsync(ICurrentActor actor, string id, CancellationToken ct)
    {
        Preview preview;
        List<PreviewSlide> slides;
        // One snapshot: a run that commits between the two reads would give a done preview with waiting slides.
        await using (await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct))
        {
            preview = await OwnAsync(actor, id, ct);
            slides = await db.PreviewSlides.AsNoTracking().Where(s => s.PreviewId == id).OrderBy(s => s.Number).ToListAsync(ct);
        }
        return new PreviewView(
            preview.Id,
            preview.PageName!,
            preview.Key == NEW_PAGE_KEY ? null : preview.Key,
            preview.TemplateLabel,
            preview.State,
            dates.Until(preview.ExpiresAt),
            [.. slides.Select(View)]);
    }

    public async Task<byte[]> PictureAsync(ICurrentActor actor, string id, int number, CancellationToken ct)
    {
        await OwnAsync(actor, id, ct);
        var key = await db.PreviewSlides.Where(s => s.PreviewId == id && s.Number == number).Select(s => s.PictureKey)
            .SingleOrDefaultAsync(ct);
        return (key is null ? null : await BytesAsync(key, ct)) ?? throw new NotFoundException(DraftRenders.NOT_FOUND);
    }

    public async Task<IReadOnlyList<PreviewPicture>> PicturesAsync(PreviewRun run, CancellationToken ct)
    {
        var slides = await db.PreviewSlides.AsNoTracking()
            .Where(s => s.PreviewId == run.PreviewId && s.Run == run.Run && s.State == PreviewSlideState.Drawn)
            .OrderBy(s => s.Number)
            .ToListAsync(ct);
        var pictures = new List<PreviewPicture>();
        var gone = false;
        foreach (var slide in slides)
        {
            var png = await BytesAsync(slide.PictureKey!, ct);
            if (png is null)
            {
                gone = true;
                break;
            }
            pictures.Add(new PreviewPicture(slide.Number, png, Findings(slide)));
        }
        // Asked after the reads: a run that started meanwhile has deleted pictures of this one.
        if (!await db.Previews.AnyAsync(p => p.Id == run.PreviewId && p.Run == run.Run, ct))
        {
            return [];
        }
        return gone ? throw new InvalidOperationException($"Preview {run.PreviewId} names a picture that isn't stored.") : pictures;
    }

    public async Task<IReadOnlyList<string>> MissingImagesAsync(string previewId, IReadOnlyList<string> names, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var owner = await db.Previews.Where(p => p.Id == previewId && p.ExpiresAt > now).Select(p => (Guid?)p.OwnerId).SingleOrDefaultAsync(ct)
            ?? throw new NotFoundException(DraftRenders.NOT_FOUND);
        var existing = await images.OfAsync(previewId, owner, ct);
        return [.. names.Where(name => !existing.ContainsKey(name))];
    }

    // The actor's own preview, unexpired and not the pictures one. Every other case is the same 404.
    private async Task<Preview> OwnAsync(ICurrentActor actor, string id, CancellationToken ct)
    {
        var owner = actor.PresenterId;
        var now = clock.GetUtcNow();
        return await db.Previews.AsNoTracking()
                .SingleOrDefaultAsync(p => p.Id == id && p.OwnerId == owner && p.Key != PICTURES_KEY && p.ExpiresAt > now, ct)
            ?? throw new NotFoundException(DraftRenders.NOT_FOUND);
    }

    // False once a newer run has started. The picture the slide had, if any, is deleted. The statement is its own
    // commit, so it takes no token: cancelled half way, it could be saved and the old picture never deleted.
    private async Task<bool> WriteSlideAsync(
        PreviewRun run, int number, PreviewSlideState state, string? error, string? findings, string? pictureKey)
    {
        var before = await db.Database.SqlQuery<string?>($"""
            UPDATE "PreviewSlides" AS s
            SET "State" = {state.ToString()}, "Error" = {error}, "FindingsJson" = {findings}, "PictureKey" = {pictureKey}
            FROM (SELECT "PreviewId", "Number", "PictureKey" FROM "PreviewSlides"
                  WHERE "PreviewId" = {run.PreviewId} AND "Number" = {number} FOR UPDATE) AS old
            WHERE s."PreviewId" = old."PreviewId" AND s."Number" = old."Number" AND s."Run" = {run.Run}
            RETURNING old."PictureKey" AS "Value"
            """).ToListAsync(CancellationToken.None);
        await blobs.DeleteLeftoversAsync([.. before.OfType<string>()], logger);
        return before.Count == 1;
    }

    // Removes an expired preview's slides and files, and returns their blob keys. The run moves on, so nothing still
    // drawing for it can write.
    private async Task<List<string>> EmptyAsync(string id, CancellationToken ct)
    {
        await db.Previews.Where(p => p.Id == id).ExecuteUpdateAsync(set => set
            .SetProperty(p => p.Run, p => p.Run + 1)
            .SetProperty(p => p.State, PreviewState.Empty)
            .SetProperty(p => p.Title, (string?)null)
            .SetProperty(p => p.TemplateRef, (string?)null)
            .SetProperty(p => p.TemplateVersion, (int?)null)
            .SetProperty(p => p.TemplateLabel, (string?)null)
            .SetProperty(p => p.SlidesJson, (string?)null), ct);
        var keys = await db.PreviewSlides.Where(s => s.PreviewId == id && s.PictureKey != null).Select(s => s.PictureKey!).ToListAsync(ct);
        keys.AddRange(await db.PreviewFiles.Where(f => f.PreviewId == id).Select(f => f.BlobKey).ToListAsync(ct));
        await db.PreviewSlides.Where(s => s.PreviewId == id).ExecuteDeleteAsync(ct);
        await db.PreviewFiles.Where(f => f.PreviewId == id).ExecuteDeleteAsync(ct);
        return keys;
    }

    private async Task<byte[]?> BytesAsync(string key, CancellationToken ct)
    {
        var blob = await blobs.GetAsync(key, ct);
        if (blob is null)
        {
            return null;
        }
        await using var content = blob.Content;
        using var bytes = new MemoryStream();
        await content.CopyToAsync(bytes, ct);
        return bytes.ToArray();
    }

    private static IReadOnlyList<SlideFinding> Findings(PreviewSlide slide)
        => slide.FindingsJson is null ? [] : JsonSerializer.Deserialize<List<SlideFinding>>(slide.FindingsJson)!;

    private static PreviewSlideView View(PreviewSlide slide) => new(
        slide.Number,
        slide.Name!,
        slide.State,
        slide.Notes,
        slide.Error,
        // A note asks the agent to look; it is no warning to the person.
        [.. Findings(slide).Where(f => f.Severity != FindingSeverity.Note).Select(f => f.Message)],
        slide.PictureKey is null
            ? null
            : $"/api/previews/{slide.PreviewId}/slides/{slide.Number}/picture?v={slide.PictureKey[(slide.PictureKey.LastIndexOf('/') + 1)..]}");
}
