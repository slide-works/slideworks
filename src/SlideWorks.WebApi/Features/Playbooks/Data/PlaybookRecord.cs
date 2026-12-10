using SlideWorks.WebApi.Features.Decks;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks.Data;

// A saved procedure for building one kind of deck (SW-1405 C1): its prompt, its declared inputs and optionally the template
// the deck is made on. Shared but never versioned (D5); soft-deleted by DeletedAt (D15).
public class PlaybookRecord
{
    public const string ID_PREFIX = "pbk_";

    // "pbk_" plus 12 characters from the DeckIds alphabet.
    public required string Id { get; set; }

    public Guid OwnerId { get; set; }

    public required string Name { get; set; }

    // Unique per owner among the live playbooks.
    public required string ShortName { get; set; }

    public required string Purpose { get; set; }

    // A "tpl_" id or a built-in name, never a version (D11). Null when the playbook names no template.
    public string? TemplateRef { get; set; }

    public required string Prompt { get; set; }

    // A JSON array of {name, description, required, example}, zero to 25 items.
    public string InputsJson { get; set; } = "[]";

    public DeckSharing Access { get; set; }

    // Starts at 1; goes up by 1 on every save.
    public long Revision { get; set; } = 1;

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    // Who saved it last and how: "edited by Claude via MCP" (D24).
    public string UpdatedByName { get; set; } = "";

    public ActorVia UpdatedVia { get; set; }

    public DateTimeOffset? DeletedAt { get; set; }
}
