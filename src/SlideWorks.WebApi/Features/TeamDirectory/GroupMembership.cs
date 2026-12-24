using Agoda.IoC.Core;
using SlideWorks.WebApi.Data;
using SlideWorks.WebApi.Features.Sharing;

namespace SlideWorks.WebApi.Features.TeamDirectory;

[RegisterPerRequest(For = typeof(IGroupMembership))]
public sealed class GroupMembership(AppDbContext db, DirectorySettings settings) : IGroupMembership
{
    public bool On => settings.On;

    public IQueryable<string> GroupIdsOf(string? email)
    {
        var normalized = string.IsNullOrWhiteSpace(email) ? null : ViewerEmails.Normalize(email);
        return Members.Where(m => m.Email == normalized).Select(m => m.GroupId);
    }

    public IQueryable<GroupMemberRow> Members
    {
        get
        {
            // A filter rather than an empty array: the caller composes this into its own EF query.
            var enabled = settings.On;
            return from member in db.DirectoryGroupMembers
                   join grp in db.DirectoryGroups on member.GroupId equals grp.Id
                   where enabled && member.RemovedAt == null && grp.DeletedAt == null
                   select new GroupMemberRow { GroupId = member.GroupId, Email = member.Email };
        }
    }
}
