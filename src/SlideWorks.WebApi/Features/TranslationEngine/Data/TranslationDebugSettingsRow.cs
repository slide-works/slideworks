namespace SlideWorks.WebApi.Features.TranslationEngine.Data;

// The admin's caption debug switch: one row, Id = 1, made on the first switch and changed in place after; never deleted.
// No row means off. Only Features/TranslationEngine writes it (TranslationEngineDataGuardTests).
public class TranslationDebugSettingsRow
{
    // The only Id the table allows (a check holds it to this).
    public const int SINGLE_ID = 1;

    public int Id { get; set; } = SINGLE_ID;

    // While on, every translated caption line also carries the text it was translated from (CaptionLine.Source).
    public bool CaptionDebug { get; set; }

    // UTC.
    public DateTimeOffset ChangedAt { get; set; }

    public Guid? ChangedByUserId { get; set; }
}
