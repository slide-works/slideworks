namespace SlideWorks.WebApi.Features.Usage.Data;

// The admin's answer about feature counts: one row, Id = 1, made on the first answer and changed in place after; never
// deleted. No row means they are on and no admin has answered the notice yet. Only Features/Usage writes it.
public class UsageSettingsRow
{
    // The only Id the table allows (a check holds it to this).
    public const int SINGLE_ID = 1;

    public int Id { get; set; } = SINGLE_ID;

    public bool On { get; set; }

    // UTC.
    public DateTimeOffset ChangedAt { get; set; }

    public Guid? ChangedByUserId { get; set; }
}
