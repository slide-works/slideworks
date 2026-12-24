namespace SlideWorks.WebApi.Features.TeamDirectory;

// Who is on which team (C1). Every access rule asks here, so a sync changes access on the next request. Both queries run on
// the request's AppDbContext and compose into other queries; capture one in a variable before using it inside a query.
public interface IGroupMembership
{
    // Whether a team directory is set up. While it is off, teams give no access.
    bool On { get; }

    // The ids of the live groups that hold this email; empty when the directory is off or the email is null.
    IQueryable<string> GroupIdsOf(string? email);

    // Every live membership, for a rule about someone other than the caller; empty when the directory is off.
    IQueryable<GroupMemberRow> Members { get; }
}
