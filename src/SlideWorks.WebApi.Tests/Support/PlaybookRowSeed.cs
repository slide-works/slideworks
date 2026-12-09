using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Tests.Support;

// Writes playbook rows straight to the database, for tests only: a playbook, a viewer, a sharing level and a soft delete.
// It lets a task test against playbooks without another task's code. It is the only place a test writes playbook rows, and
// the one exception to seeding through the routes or MCP. Stamps come from the app's clock. The owner is signed in through
// TestPeople, as every test person is.
public static class PlaybookRowSeed
{
    private static readonly JsonSerializerOptions JSON = new(JsonSerializerDefaults.Web);

    // A private playbook owned by `owner`. Returns its "pbk_" id.
    public static async Task<string> PlaybookAsync(
        WebApplicationFactory<ApiMarker> factory,
        TestUser owner,
        string shortName,
        string name = "Seeded playbook",
        string purpose = "Builds a seeded deck.",
        string prompt = "Build the deck from the data.",
        string? template = null,
        IReadOnlyList<PlaybookSeedInput>? inputs = null,
        DeckSharing access = DeckSharing.Private)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var user = await TestPeople.SignInAsync(scope.ServiceProvider, owner);
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow();
        var playbook = new PlaybookRecord
        {
            Id = PlaybookRecord.ID_PREFIX + DeckIds.New(),
            OwnerId = user.Id,
            Name = name,
            ShortName = shortName,
            Purpose = purpose,
            TemplateRef = template,
            Prompt = prompt,
            InputsJson = JsonSerializer.Serialize((inputs ?? []).Select(i => new { name = i.Name, description = i.Description, required = i.Required, example = i.Example }), JSON),
            Access = access,
            CreatedAt = now,
            UpdatedAt = now,
            UpdatedByName = owner.Name,
            UpdatedVia = ActorVia.Web,
        };
        db.Playbooks.Add(playbook);
        await db.SaveChangesAsync();
        return playbook.Id;
    }

    public static async Task ViewerAsync(WebApplicationFactory<ApiMarker> factory, string playbookId, string email)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        db.PlaybookViewers.Add(new PlaybookViewer { PlaybookId = playbookId, Email = email.Trim().ToLowerInvariant() });
        await db.SaveChangesAsync();
    }

    public static async Task AccessAsync(WebApplicationFactory<ApiMarker> factory, string playbookId, DeckSharing level)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var playbook = await db.Playbooks.SingleAsync(p => p.Id == playbookId);
        playbook.Access = level;
        await db.SaveChangesAsync();
    }

    public static async Task DeletedAsync(WebApplicationFactory<ApiMarker> factory, string playbookId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var playbook = await db.Playbooks.SingleAsync(p => p.Id == playbookId);
        playbook.DeletedAt = scope.ServiceProvider.GetRequiredService<TimeProvider>().GetUtcNow();
        await db.SaveChangesAsync();
    }
}
