using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.Core;
using SlideWorks.Core.Translations;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.LiveSpeech.Data;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// The speech model list over the SpeechModels table (L4, L5, D29). The first read or write seeds the table from the seed file
// when it holds no row at all (a removed row counts, so a removed model is never seeded back). The manifest lists only the
// active models; the admin list lists every model not removed. Removing sets RemovedAt. The latency table reads the last 30
// days of deliveries and works the percentiles out in memory (D37).
[RegisterPerRequest(For = typeof(ISpeechModels))]
public class SpeechModels(AppDbContext db, ICurrentActor actor, TimeProvider clock) : ISpeechModels
{
    private const string FILE_REFUSAL = "Each file needs a role, an https URL, a size and a SHA-256.";

    // Another request, on this pod or another, seeded the same ids first.
    private const string SEED_KEY = "PK_SpeechModels";

    // Invariant: one list write at a time across every pod (add checks the id is free, activate and remove keep one active
    // model per language), so each write takes this lock around its checks and its save.
    private const string LOCK = "speech-models";

    private static readonly HashSet<string> ROLES = ["encoder", "decoder", "joiner", "tokens", "vad"];

    private static readonly TimeSpan WINDOW = TimeSpan.FromDays(30);

    public async Task<SpeechModelsView> ManifestAsync(CancellationToken cancellationToken)
    {
        await SeedIfEmptyAsync(cancellationToken);
        var rows = await db.SpeechModels.AsNoTracking().Where(m => m.RemovedAt == null && m.Active).ToListAsync(cancellationToken);
        return new SpeechModelsView(rows.OrderBy(m => m.Purpose, StringComparer.Ordinal).ThenBy(m => m.Id, StringComparer.Ordinal).Select(ViewOf).ToList());
    }

    public async Task<AdminSpeechView> AdminViewAsync(CancellationToken cancellationToken)
    {
        await SeedIfEmptyAsync(cancellationToken);
        return await BuildAdminViewAsync(cancellationToken);
    }

    public async Task<AdminSpeechView> AddAsync(AdminSpeechModelInput input, CancellationToken cancellationToken)
    {
        await SeedIfEmptyAsync(cancellationToken);
        await WithGateAsync(() => AddExclusivelyAsync(input, cancellationToken), cancellationToken);
        return await BuildAdminViewAsync(cancellationToken);
    }

    private async Task AddExclusivelyAsync(AdminSpeechModelInput input, CancellationToken cancellationToken)
    {
        var id = input.Id?.Trim();
        if (string.IsNullOrEmpty(id))
        {
            throw new BadRequestException("Give the model an id.");
        }
        if (await db.SpeechModels.AnyAsync(m => m.Id == id, cancellationToken))
        {
            throw new ConflictException($"{id} is already in the list.");
        }
        var languages = input.Purpose == SpeechModelPurpose.Stt ? CheckedLanguages(input.Languages ?? []) : [];
        var files = CheckedFiles(input.Files);
        var now = clock.GetUtcNow();
        db.SpeechModels.Add(new SpeechModelRow
        {
            Id = id,
            Purpose = SpeechModelJson.Word(input.Purpose),
            Engine = input.Engine,
            ModelType = input.ModelType,
            LanguagesJson = SpeechModelJson.Write(languages),
            FilesJson = SpeechModelJson.Write(files),
            Bytes = files.Sum(f => f.Bytes),
            Licence = input.Licence,
            Active = false,
            AddedAt = now,
            ChangedAt = now,
            ChangedByUserId = actor.PresenterId,
        });
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task<AdminSpeechView> ActivateAsync(string id, CancellationToken cancellationToken)
    {
        await SeedIfEmptyAsync(cancellationToken);
        await WithGateAsync(() => ActivateExclusivelyAsync(id, cancellationToken), cancellationToken);
        return await BuildAdminViewAsync(cancellationToken);
    }

    private async Task ActivateExclusivelyAsync(string id, CancellationToken cancellationToken)
    {
        var model = await FindAsync(id, cancellationToken);
        var now = clock.GetUtcNow();
        var languages = SpeechModelJson.Languages(model.LanguagesJson);
        var others = await db.SpeechModels.Where(m => m.RemovedAt == null && m.Active && m.Purpose == model.Purpose && m.Id != model.Id).ToListAsync(cancellationToken);
        foreach (var other in others.Where(o => model.Purpose == "vad" || SpeechModelJson.Languages(o.LanguagesJson).Intersect(languages).Any()))
        {
            other.Active = false;
            Touch(other, now);
        }
        model.Active = true;
        Touch(model, now);
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task<AdminSpeechView> RemoveAsync(string id, CancellationToken cancellationToken)
    {
        await SeedIfEmptyAsync(cancellationToken);
        await WithGateAsync(() => RemoveExclusivelyAsync(id, cancellationToken), cancellationToken);
        return await BuildAdminViewAsync(cancellationToken);
    }

    private async Task RemoveExclusivelyAsync(string id, CancellationToken cancellationToken)
    {
        var model = await FindAsync(id, cancellationToken);
        if (model.Active)
        {
            throw new ConflictException(model.Purpose == "vad"
                ? "Make another voice detector active first."
                : $"Make another model active for {LanguageName(SpeechModelJson.Languages(model.LanguagesJson)[0])} first.");
        }
        var now = clock.GetUtcNow();
        model.RemovedAt = now;
        Touch(model, now);
        await db.SaveChangesAsync(cancellationToken);
    }

    private async Task WithGateAsync(Func<Task> write, CancellationToken cancellationToken)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        await db.LockAsync(LOCK, cancellationToken);
        await write();
        await transaction.CommitAsync(cancellationToken);
    }

    private async Task SeedIfEmptyAsync(CancellationToken cancellationToken)
    {
        if (await db.SpeechModels.AnyAsync(cancellationToken))
        {
            return;
        }
        var now = clock.GetUtcNow();
        foreach (var entry in SpeechModelSeed.Load())
        {
            var files = entry.Files.Select(f => new SpeechModelFile(f.Role, f.Name, f.Url, f.Bytes, f.Sha256)).ToList();
            db.SpeechModels.Add(new SpeechModelRow
            {
                Id = entry.Id,
                Purpose = SpeechModelJson.Word(SpeechModelJson.Purpose(entry.Purpose)),
                Engine = entry.Engine,
                ModelType = entry.ModelType,
                LanguagesJson = SpeechModelJson.Write(entry.Languages),
                FilesJson = SpeechModelJson.Write(files),
                Bytes = files.Sum(f => f.Bytes),
                Licence = entry.Licence,
                Active = entry.Active,
                AddedAt = now,
                ChangedAt = now,
            });
        }
        try
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException error) when (db.IsUniqueViolation(error, SEED_KEY))
        {
            // Another request seeded first: its rows are the seed, so drop ours and carry on.
            db.ChangeTracker.Clear();
        }
    }

    private async Task<SpeechModelRow> FindAsync(string id, CancellationToken cancellationToken)
        => await db.SpeechModels.SingleOrDefaultAsync(m => m.Id == id && m.RemovedAt == null, cancellationToken)
            ?? throw new NotFoundException("That model isn't in the list.");

    private void Touch(SpeechModelRow model, DateTimeOffset now)
    {
        model.ChangedAt = now;
        model.ChangedByUserId = actor.PresenterId;
    }

    private static List<string> CheckedLanguages(IReadOnlyList<string> languages)
    {
        if (languages.FirstOrDefault(code => LanguageCatalogue.Find(code) is null) is { } unsupported)
        {
            throw new BadRequestException($"{unsupported} isn't a supported language.");
        }
        if (languages.Count == 0)
        {
            throw new BadRequestException("A speech model needs at least one language.");
        }
        return languages.Distinct(StringComparer.Ordinal).ToList();
    }

    private static List<SpeechModelFile> CheckedFiles(IReadOnlyList<SpeechModelFile>? files)
    {
        if (files is null || files.Count == 0 || files.Any(f => !IsWholeFile(f)))
        {
            throw new BadRequestException(FILE_REFUSAL);
        }
        return files.ToList();
    }

    private static bool IsWholeFile(SpeechModelFile? file)
        => file is not null
            && file.Role is not null && ROLES.Contains(file.Role)
            && !string.IsNullOrWhiteSpace(file.Name)
            && Uri.TryCreate(file.Url, UriKind.Absolute, out var url) && url.Scheme == Uri.UriSchemeHttps
            && file.Bytes > 0
            && file.Sha256 is { Length: 64 } sha && sha.All(c => c is (>= '0' and <= '9') or (>= 'a' and <= 'f'));

    private static string LanguageName(string code) => LanguageCatalogue.Find(code)?.EnglishName ?? code;

    private static SpeechModelView ViewOf(SpeechModelRow row)
        => new(row.Id, SpeechModelJson.Purpose(row.Purpose), row.Engine, row.ModelType, SpeechModelJson.Languages(row.LanguagesJson), SpeechModelJson.Files(row.FilesJson), row.Bytes, row.Licence);

    private async Task<AdminSpeechView> BuildAdminViewAsync(CancellationToken cancellationToken)
    {
        var rows = await db.SpeechModels.AsNoTracking().Where(m => m.RemovedAt == null).ToListAsync(cancellationToken);
        var models = rows
            .OrderBy(m => m.AddedAt).ThenBy(m => m.Id, StringComparer.Ordinal)
            .Select(m => new AdminSpeechModel(m.Id, SpeechModelJson.Purpose(m.Purpose), SpeechModelJson.Languages(m.LanguagesJson), m.Bytes, m.Active, m.Licence, DisplayDate.Day(m.AddedAt)))
            .ToList();
        var since = clock.GetUtcNow() - WINDOW;
        var samples = await (
            from delivery in db.CaptionDeliveries.AsNoTracking()
            join line in db.CaptionLines.AsNoTracking() on delivery.LineId equals line.Id
            where line.ReceivedAt >= since
            select new SpeechDeliverySample(line.Id, line.SttModelId, line.SttMs, delivery.TranslateModelId, delivery.Outcome, delivery.TranslateMs, delivery.SendMs))
            .ToListAsync(cancellationToken);
        // Lines read directly, not through the delivery join: a line cleanup dropped has no deliveries. A line without a model id
        // has no table row to count in.
        var cleanup = await db.CaptionLines.AsNoTracking()
            .Where(l => l.ReceivedAt >= since && l.CleanupOutcome != null && l.CleanupOutcome != CleanupOutcome.Off && l.CleanupModelId != null)
            .Select(l => new CleanupSample(l.CleanupModelId!, l.CleanupOutcome!.Value, l.CleanupMs))
            .ToListAsync(cancellationToken);
        return new AdminSpeechView(models, SpeechLatency.Rows(samples), SpeechCleanup.Rows(cleanup), "Last 30 days");
    }
}
