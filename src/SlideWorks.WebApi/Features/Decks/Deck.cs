namespace SlideWorks.WebApi.Features.Decks;

public class Deck
{
    // 12-character random base62; the only id in every URL, API, tool and hub call.
    public required string Id { get; set; }

    // Cosmetic, from the title.
    public required string Slug { get; set; }

    public required string Title { get; set; }

    public string? Subtitle { get; set; }

    public string? Author { get; set; }

    // The deck's parts as a JSON array of strings.
    public required string PartsJson { get; set; }

    public Guid OwnerId { get; set; }

    public DeckSharing Sharing { get; set; }

    // The deck's change counter; each change stamps the slides it touched with the new value.
    public long Revision { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }

    public DateTimeOffset? DeletedAt { get; set; }

    // The deck this one is inside, or null. One level deep, and the two may have different owners. No foreign key.
    public string? ParentId { get; set; }

    // The parent this deck went to Trash with, so restoring that parent brings it back, or null. No foreign key.
    public string? DeletedWithId { get; set; }

    // The deck's look (L5): a template and a palette by name, from the template and palette catalogues.
    public required string Template { get; set; }

    // The published version of an uploaded template the deck uses, or null for a built-in template.
    public int? TemplateVersion { get; set; }

    public required string Palette { get; set; }

    // Token overrides on Palette, as a JSON object of token name to #rrggbb, or null for none.
    public string? PaletteTokensJson { get; set; }

    // An uploaded image of this deck shown as the logo, or null for none.
    public string? LogoImageId { get; set; }

    // Starts from the template's chrome.draft; the chrome shows a draft mark while it is set.
    public bool Draft { get; set; }

    // Chrome overrides { tracker?, footer?, progress? } as JSON; null (or an absent key) means the template's default.
    public string? ChromeJson { get; set; }

    // The talk length in minutes (SW-4 P7, 1-600), or null for none. The presenter's timer shows time left against it.
    public int? TalkMinutes { get; set; }

    // The standing join code (J1): 6 digits from 100000 to 999999, unique across decks, assigned at creation. Every Go live
    // opens a session behind the same code. DeckCommands assigns it; the empty default only serves decks built in memory.
    public string JoinCode { get; set; } = "";
}
