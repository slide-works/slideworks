namespace SlideWorks.WebApi.Features.LiveSpeech.Data;

// A speech model the app may download (L4/L8): the catalogue of speech-to-text and voice-activity models. Seeded once from
// speech-models.seed.json when the table is empty, then changed from the admin page. Removing sets RemovedAt; rows are never
// deleted. Written only under Features/LiveSpeech and Realtime/Captions (LiveSpeechDataGuardTests).
public class SpeechModelRow
{
    public required string Id { get; set; }

    // "stt" or "vad", as on the wire (a check holds it).
    public required string Purpose { get; set; }

    public required string Engine { get; set; }

    public required string ModelType { get; set; }

    // A JSON array of language codes; empty for a voice detector.
    public required string LanguagesJson { get; set; }

    // A JSON array of the model's files (role, name, url, bytes, sha256).
    public required string FilesJson { get; set; }

    // The sum of the files' sizes.
    public long Bytes { get; set; }

    public string? Licence { get; set; }

    public bool Active { get; set; }

    public DateTimeOffset AddedAt { get; set; }

    public DateTimeOffset ChangedAt { get; set; }

    // The admin who last changed it; null when it was seeded.
    public Guid? ChangedByUserId { get; set; }

    public DateTimeOffset? RemovedAt { get; set; }
}
