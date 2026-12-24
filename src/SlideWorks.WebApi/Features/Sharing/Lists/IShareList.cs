using SlideWorks.WebApi.Features.Sharing.Email;
using SlideWorks.WebApi.Features.Sharing.Views;

namespace SlideWorks.WebApi.Features.Sharing.Lists;

// The rules of a share list that decks, playbooks and pages have in common (C8). It reads and never writes.
//
// A share runs in this order, inside one write transaction:
//   1. lock the item (db.LockAsync with "deck:{id}", "playbook:{id}" or "page:{id}")
//   2. check that the caller owns it
//   3. CheckAsync
//   4. IShareGuard.AdmitAsync, with AddedEmails only
//   5. write the rows
//   6. IShareRecipients.RecordAsync, with AddedEmails
//   7. commit
// and only then IShareNotifier.QueueAsync. Teams never reach the guard, the share log or the notifier (D9).
public interface IShareList
{
    // people is the whole wanted list; teams is too, and null keeps currentTeams. ownerEmail is dropped from the people,
    // and of an email or a team given twice the first counts. currentPeople and currentTeams are the live rows. A refusal
    // is a BadRequestException that starts with "people:" or "teams:".
    Task<ShareListCheck> CheckAsync(
        IReadOnlyList<SharingPersonUpdate> people,
        IReadOnlyList<SharingTeamUpdate>? teams,
        string? ownerEmail,
        IReadOnlyList<SharePerson> currentPeople,
        IReadOnlyList<ShareTeam> currentTeams);

    // The views of the live rows of one item. A team the directory deleted is Gone and has nobody on it.
    Task<ShareListRows> RowsAsync(IReadOnlyList<SharePerson> people, IReadOnlyList<ShareTeam> teams);

    // For lists of items: item id to the name of the team this email gets in through, the one with the highest access and
    // of equals the first by name. An item has no entry when no team gets the email in, or an email grant is as high. It
    // answers from the grants alone, so pass only items the reader can open and doesn't own.
    Task<IReadOnlyDictionary<string, string>> ThroughAsync(ShareKind kind, IReadOnlyList<string> itemIds, string? email);
}
