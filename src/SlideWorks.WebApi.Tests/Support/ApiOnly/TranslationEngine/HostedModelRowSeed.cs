using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.TranslationEngine;
using SlideWorks.WebApi.Features.TranslationEngine.Data;

namespace SlideWorks.WebApi.Tests.Support.ApiOnly.TranslationEngine;

// Writes OpenRouter model rows straight to the database, for tests only (SW-1261): it inserts one TranslationHostedModelRow
// (or soft-deletes one) and then awaits TranslationModels.ReloadAsync, so the host's list already shows it. It is the only
// test code that writes this table, and the one exception to seeding through the public routes. Its test project is
// WebApi.Tests only, so it is left out of the acceptance compile. A failed insert (the unique index) throws before the reload.
public sealed class HostedModelRowSeed(IServiceProvider services)
{
    public async Task<TranslationHostedModelRow> AddAsync(
        string id,
        string remoteModel,
        string? displayName = null,
        IReadOnlyList<string>? languages = null,
        int timeoutMs = 3000,
        int parallel = 8,
        bool denyDataCollection = true,
        bool reasoningOff = true,
        DateTimeOffset? createdAt = null)
    {
        var row = new TranslationHostedModelRow
        {
            Id = id,
            DisplayName = displayName ?? id,
            RemoteModel = remoteModel,
            LanguagesJson = JsonSerializer.Serialize(languages ?? ["en", "th", "ja"]),
            TimeoutMs = timeoutMs,
            Parallel = parallel,
            DenyDataCollection = denyDataCollection,
            ReasoningOff = reasoningOff,
            CreatedAt = createdAt ?? services.GetRequiredService<TimeProvider>().GetUtcNow(),
        };
        await using (var scope = services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.TranslationHostedModels.Add(row);
            await db.SaveChangesAsync();
        }
        await ReloadAsync();
        return row;
    }

    // A row another pod added: it is in the table, and this host's list shows it after its next reload.
    public async Task AddWithoutReloadAsync(string id, string remoteModel)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.TranslationHostedModels.Add(new TranslationHostedModelRow
        {
            Id = id,
            DisplayName = id,
            RemoteModel = remoteModel,
            LanguagesJson = "[\"en\",\"th\"]",
            TimeoutMs = 3000,
            Parallel = 8,
            CreatedAt = services.GetRequiredService<TimeProvider>().GetUtcNow(),
        });
        await db.SaveChangesAsync();
    }

    // Soft-deletes the row, as removing a model does.
    public async Task RemoveAsync(string id)
    {
        var now = services.GetRequiredService<TimeProvider>().GetUtcNow();
        await using (var scope = services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            await db.TranslationHostedModels.Where(row => row.Id == id).ExecuteUpdateAsync(set => set.SetProperty(row => row.RemovedAt, now));
        }
        await ReloadAsync();
    }

    private Task ReloadAsync() => services.GetRequiredService<TranslationModels>().ReloadAsync(CancellationToken.None);
}
