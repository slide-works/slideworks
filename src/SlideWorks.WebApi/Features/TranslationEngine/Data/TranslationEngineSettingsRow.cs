namespace SlideWorks.WebApi.Features.TranslationEngine.Data;

// The translation engine's admin settings (SW-943 K8): one row, Id = 1, holding the default model. Seeded from
// Translation:DefaultModel on first read, then changed in place from the admin page; never deleted. Only
// Features/TranslationEngine writes it (TranslationEngineDataGuardTests).
public class TranslationEngineSettingsRow
{
    // The only Id the table allows (a check holds it to this).
    public const int SINGLE_ID = 1;

    public int Id { get; set; } = SINGLE_ID;

    public required string DefaultModelId { get; set; }

    // UTC.
    public DateTimeOffset ChangedAt { get; set; }

    // The admin who last changed it, or null when it was seeded from config.
    public Guid? ChangedByUserId { get; set; }
}
