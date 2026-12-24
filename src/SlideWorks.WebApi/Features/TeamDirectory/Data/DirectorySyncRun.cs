namespace SlideWorks.WebApi.Features.TeamDirectory.Data;

// One sync of the directory. FinishedAt is null while it is Running; Message is null when it synced.
public class DirectorySyncRun
{
    public const int MESSAGE_MAX = 500;

    public Guid Id { get; set; }

    public DateTimeOffset StartedAt { get; set; }

    public DateTimeOffset? FinishedAt { get; set; }

    public DirectorySyncResult Result { get; set; }

    public bool Scheduled { get; set; }

    public int GroupsAdded { get; set; }

    public int GroupsRenamed { get; set; }

    public int GroupsDeleted { get; set; }

    public int MembersAdded { get; set; }

    public int MembersRemoved { get; set; }

    public string? Message { get; set; }
}
