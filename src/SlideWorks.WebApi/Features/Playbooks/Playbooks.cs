using System.Text.Json;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;
using SlideWorks.WebApi.Infrastructure.Database;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks;

// IPlaybooks over the database (SW-1405 C2). Visibility is IPlaybookAccess's, the template rule IPlaybookTemplateUsability's.
// Every write runs in one transaction: owner, then revision, then validation, then the row. A refusal writes nothing.
[RegisterPerRequest(For = typeof(IPlaybooks))]
public sealed class Playbooks(
    AppDbContext db,
    IPlaybookAccess access,
    IPlaybookTemplateUsability usability,
    IPublicUrls urls,
    IDisplayDates dates,
    TimeProvider clock) : IPlaybooks
{
    private const string SHORT_NAME_INDEX = "IX_Playbooks_OwnerId_ShortName";
    private const string COPY_SUFFIX = " (copy)";
    private const int COPY_NAME_CUT = PlaybookLimits.NAME_MAX - 7;

    private static readonly JsonSerializerOptions JSON = new(JsonSerializerDefaults.Web);

    public async Task<PlaybooksView> ListAsync(ICurrentActor actor)
    {
        var me = actor.PresenterId;
        var rows = await RowsAsync(actor, access.VisibleTo(actor, NormalizedEmail(actor)));
        return new PlaybooksView(
            [.. rows.Where(r => r.Record.OwnerId == me).OrderByDescending(r => r.Record.UpdatedAt).Select(r => r.View)],
            [.. rows.Where(r => r.Record.OwnerId != me).OrderByDescending(r => r.Record.UpdatedAt).Select(r => r.View)]);
    }

    public async Task<PlaybookEditorView> GetAsync(ICurrentActor actor, string id)
        => await EditorAsync(actor, await access.FindVisibleAsync(actor, id) ?? throw NotFound(id));

    public async Task<PlaybookEditorView> CreateAsync(ICurrentActor actor, PlaybookWrite write)
    {
        var me = actor.PresenterId ?? throw NotFound("playbook");
        var name = write.Name.Trim();
        var purpose = write.Purpose.Trim();
        PlaybookValidation.Check(name, write.ShortName, purpose, write.Prompt, write.Inputs);
        var template = await CheckTemplateAsync(actor, write.Template);
        await using var transaction = await db.Database.BeginTransactionAsync();
        if (await ShortNameTakenAsync(me, write.ShortName, null))
        {
            throw Taken(write.ShortName);
        }
        var now = clock.GetUtcNow();
        var record = new PlaybookRecord
        {
            Id = PlaybookRecord.ID_PREFIX + DeckIds.New(),
            OwnerId = me,
            Name = name,
            ShortName = write.ShortName,
            Purpose = purpose,
            TemplateRef = template,
            Prompt = write.Prompt,
            InputsJson = JsonSerializer.Serialize(write.Inputs, JSON),
            Access = DeckSharing.Private,
            CreatedAt = now,
            UpdatedAt = now,
            UpdatedByName = actor.Name ?? "",
            UpdatedVia = actor.Via,
        };
        db.Playbooks.Add(record);
        await SaveAsync(write.ShortName);
        await transaction.CommitAsync();
        return await EditorAsync(actor, record);
    }

    public async Task<PlaybookEditorView> UpdateAsync(ICurrentActor actor, string id, PlaybookPatch patch, long? revision)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        var seen = await access.FindVisibleAsync(actor, id) ?? throw NotFound(id);
        if (!access.CanEdit(actor, seen))
        {
            throw NotOwner();
        }
        // FindVisibleAsync does not track, so the row to change is loaded again.
        var record = await db.Playbooks.SingleAsync(p => p.Id == id);
        if ((revision ?? record.Revision) != record.Revision)
        {
            throw new PlaybookRefusedException(PlaybookErrorCodes.REVISION_STALE, null, "This playbook changed after you opened it.");
        }
        var name = patch.Name?.Trim() ?? record.Name;
        var shortName = patch.ShortName ?? record.ShortName;
        var purpose = patch.Purpose?.Trim() ?? record.Purpose;
        var prompt = patch.Prompt ?? record.Prompt;
        var inputs = patch.Inputs ?? ReadInputs(record);
        PlaybookValidation.Check(name, shortName, purpose, prompt, inputs);
        var template = patch.Template is null ? record.TemplateRef : await CheckTemplateAsync(actor, patch.Template, record.TemplateRef);
        if (shortName != record.ShortName && await ShortNameTakenAsync(record.OwnerId, shortName, record.Id))
        {
            throw Taken(shortName);
        }

        record.Name = name;
        record.ShortName = shortName;
        record.Purpose = purpose;
        record.Prompt = prompt;
        record.InputsJson = patch.Inputs is null ? record.InputsJson : JsonSerializer.Serialize(inputs, JSON);
        record.TemplateRef = template;
        Stamp(record, actor);
        await SaveAsync(shortName);
        await transaction.CommitAsync();
        return await EditorAsync(actor, record);
    }

    public async Task DeleteAsync(ICurrentActor actor, string id)
    {
        await using var transaction = await db.Database.BeginTransactionAsync();
        var seen = await access.FindVisibleAsync(actor, id) ?? throw NotFound(id);
        if (!access.CanEdit(actor, seen))
        {
            throw NotOwner();
        }
        var record = await db.Playbooks.SingleAsync(p => p.Id == id);
        record.DeletedAt = clock.GetUtcNow();
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
    }

    public async Task<PlaybookEditorView> DuplicateAsync(ICurrentActor actor, string id)
    {
        var me = actor.PresenterId ?? throw NotFound(id);
        var source = await access.FindVisibleAsync(actor, id) ?? throw NotFound(id);
        await using var transaction = await db.Database.BeginTransactionAsync();
        var taken = await db.Playbooks.AsNoTracking().Where(p => p.OwnerId == me && p.DeletedAt == null).Select(p => p.ShortName).ToListAsync();
        var shortName = FreeCopyName(source.ShortName, [.. taken]);
        var now = clock.GetUtcNow();
        var record = new PlaybookRecord
        {
            Id = PlaybookRecord.ID_PREFIX + DeckIds.New(),
            OwnerId = me,
            Name = (source.Name.Length > COPY_NAME_CUT ? source.Name[..COPY_NAME_CUT] : source.Name) + COPY_SUFFIX,
            ShortName = shortName,
            Purpose = source.Purpose,
            TemplateRef = source.TemplateRef,
            Prompt = source.Prompt,
            InputsJson = source.InputsJson,
            Access = DeckSharing.Private,
            CreatedAt = now,
            UpdatedAt = now,
            UpdatedByName = actor.Name ?? "",
            UpdatedVia = actor.Via,
        };
        db.Playbooks.Add(record);
        await SaveAsync(shortName);
        await transaction.CommitAsync();
        return await EditorAsync(actor, record);
    }

    public async Task<PlaybookResolution> ResolveAsync(ICurrentActor actor, string idOrShortName)
    {
        if (idOrShortName.StartsWith(PlaybookRecord.ID_PREFIX, StringComparison.Ordinal))
        {
            var found = await access.FindVisibleAsync(actor, idOrShortName) ?? throw NotFound(idOrShortName);
            return new PlaybookResolution(await EditorAsync(actor, found), null);
        }
        var matches = await access.VisibleTo(actor, NormalizedEmail(actor)).AsNoTracking().Where(p => p.ShortName == idOrShortName).ToListAsync();
        return matches.Count switch
        {
            0 => throw NotFound(idOrShortName),
            1 => new PlaybookResolution(await EditorAsync(actor, matches[0]), null),
            _ => new PlaybookResolution(null, [.. (await RowsAsync(actor, matches)).Select(r => r.View)]),
        };
    }

    // The first of "{short}-copy", "{short}-copy-2", ... not in use, the short part cut so the whole stays within 40
    // characters and no hyphen is left dangling.
    private static string FreeCopyName(string shortName, HashSet<string> taken)
    {
        var n = 1;
        while (true)
        {
            var suffix = n == 1 ? "-copy" : $"-copy-{n}";
            var head = shortName.Length + suffix.Length > PlaybookLimits.SHORT_NAME_MAX
                ? shortName[..(PlaybookLimits.SHORT_NAME_MAX - suffix.Length)].TrimEnd('-')
                : shortName;
            var candidate = head + suffix;
            if (!taken.Contains(candidate))
            {
                return candidate;
            }
            n++;
        }
    }

    // The template ref to store: null for none (null or ""), else one the actor can use, which is also the rule create_deck
    // applies. A ref the playbook already holds stays as it is.
    private async Task<string?> CheckTemplateAsync(ICurrentActor actor, string? templateRef, string? current = null)
    {
        if (string.IsNullOrEmpty(templateRef))
        {
            return null;
        }
        if (templateRef == current)
        {
            return current;
        }
        var found = await usability.ForActorAsync(actor, templateRef, CancellationToken.None);
        return found is { Usable: true }
            ? templateRef
            : throw new PlaybookRefusedException(PlaybookErrorCodes.TEMPLATE_UNKNOWN, "template", $"There's no template '{templateRef}' you can use.");
    }

    private async Task<bool> ShortNameTakenAsync(Guid owner, string shortName, string? except)
        => await db.Playbooks.AnyAsync(p => p.OwnerId == owner && p.ShortName == shortName && p.DeletedAt == null && p.Id != except);

    private async Task SaveAsync(string shortName)
    {
        try
        {
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException error) when (db.IsUniqueViolation(error, SHORT_NAME_INDEX))
        {
            throw Taken(shortName);
        }
    }

    private void Stamp(PlaybookRecord record, ICurrentActor actor)
    {
        record.Revision++;
        record.UpdatedAt = clock.GetUtcNow();
        record.UpdatedByName = actor.Name ?? "";
        record.UpdatedVia = actor.Via;
    }

    private async Task<PlaybookEditorView> EditorAsync(ICurrentActor actor, PlaybookRecord record)
    {
        var isOwner = actor.PresenterId == record.OwnerId;
        var template = await TemplateViewAsync(actor, record.TemplateRef);
        var owner = isOwner ? null : await OwnerNameAsync(record.OwnerId);
        var sharedWith = isOwner ? await db.PlaybookViewers.CountAsync(v => v.PlaybookId == record.Id) : 0;
        return new PlaybookEditorView(
            record.Id, record.Name, record.ShortName, record.Purpose, template, record.Prompt, ReadInputs(record), record.Revision,
            access.CanEdit(actor, record), owner, record.Access, sharedWith,
            PlaybookDates.Created(dates, record), PlaybookDates.LastEdit(dates, record), $"{urls.Base}/playbooks/{record.Id}");
    }

    private async Task<List<(PlaybookRecord Record, PlaybookRowView View)>> RowsAsync(ICurrentActor actor, IQueryable<PlaybookRecord> query)
        => await RowsAsync(actor, await query.AsNoTracking().ToListAsync());

    private async Task<List<(PlaybookRecord Record, PlaybookRowView View)>> RowsAsync(ICurrentActor actor, IReadOnlyList<PlaybookRecord> records)
    {
        var owners = records.Select(r => r.OwnerId).Distinct().ToList();
        var names = await db.Users.AsNoTracking().Where(u => owners.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.Name);
        var templates = new Dictionary<string, PlaybookTemplateView?>();
        var rows = new List<(PlaybookRecord, PlaybookRowView)>();
        foreach (var record in records)
        {
            if (record.TemplateRef is { } templateRef && !templates.ContainsKey(templateRef))
            {
                templates[templateRef] = await TemplateViewAsync(actor, templateRef);
            }
            var inputs = ReadInputs(record);
            var template = record.TemplateRef is { } own ? templates[own] : null;
            var owner = actor.PresenterId == record.OwnerId ? null : names.GetValueOrDefault(record.OwnerId, "");
            rows.Add((record, new PlaybookRowView(
                record.Id, record.ShortName, record.Name, record.Purpose, template,
                inputs.Count(i => i.Required), inputs.Count(i => !i.Required), record.Access, owner, PlaybookDates.Updated(dates, record))));
        }
        return rows;
    }

    private async Task<PlaybookTemplateView?> TemplateViewAsync(ICurrentActor actor, string? templateRef)
        => await usability.ForActorAsync(actor, templateRef, CancellationToken.None) is { } found
            ? new PlaybookTemplateView(found.Ref, found.Name, found.Usable, found.Reason)
            : null;

    private async Task<string> OwnerNameAsync(Guid owner)
        => await db.Users.AsNoTracking().Where(u => u.Id == owner).Select(u => u.Name).SingleOrDefaultAsync() ?? "";

    private static IReadOnlyList<PlaybookInput> ReadInputs(PlaybookRecord record)
        => JsonSerializer.Deserialize<List<PlaybookInput>>(record.InputsJson, JSON) ?? [];

    private static string? NormalizedEmail(ICurrentActor actor) => actor.Email is { } email ? ViewerEmails.Normalize(email) : null;

    private static NotFoundException NotFound(string id) => new($"No playbook {id}.");

    private static PlaybookRefusedException NotOwner()
        => new(PlaybookErrorCodes.NOT_OWNER, null, "Only the owner can change this playbook. Duplicate it to make your own copy.");

    private static PlaybookRefusedException Taken(string shortName)
        => new(PlaybookErrorCodes.SHORT_NAME_TAKEN, "shortName", $"You already have a playbook called {shortName}.");
}
