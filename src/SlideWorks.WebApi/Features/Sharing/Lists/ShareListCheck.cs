namespace SlideWorks.WebApi.Features.Sharing.Lists;

// What a share list becomes, for the caller to write. People and Teams are the whole new lists: an entry of a current
// list that is missing here was removed. A team that stays keeps its MembersWhenShared, and a team that is new has the
// count as it is now. AddedEmails are the only ones for the limits, the share log and the email.
public sealed record ShareListCheck(
    IReadOnlyList<SharePerson> People,
    IReadOnlyList<ShareTeam> Teams,
    IReadOnlyList<string> AddedEmails);
