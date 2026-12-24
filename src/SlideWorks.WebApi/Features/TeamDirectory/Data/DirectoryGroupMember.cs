namespace SlideWorks.WebApi.Features.TeamDirectory.Data;

// One email on a team, written as ViewerEmails.Normalize writes it. The email needs no account.
public class DirectoryGroupMember
{
    public const int EMAIL_MAX = 254;

    public required string GroupId { get; set; }

    public required string Email { get; set; }

    public DateTimeOffset AddedAt { get; set; }

    public DateTimeOffset? RemovedAt { get; set; }
}
