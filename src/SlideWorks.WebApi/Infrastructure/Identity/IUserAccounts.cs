using SlideWorks.WebApi.Features.Accounts;

namespace SlideWorks.WebApi.Infrastructure.Identity;

// Who may use SlideWorks (S1): the admin's view of people and the changes an admin makes to their access. Each change
// stamps AccessChangedAt and AccessChangedBy (by is the admin's User.Id, or null for the system), and is one conditional
// update, so two admins acting at once can't leave the server without an admin. It never touches agent tokens. Every
// change but TurnOffByDirectoryAsync clears User.InactiveByDirectory, so the directory can't undo it.
public interface IUserAccounts
{
    // Pending first (oldest request first), then approved, then rejected (each by name).
    Task<IReadOnlyList<User>> ListAsync();

    // One page of ListAsync's order. search matches part of the name or the email, ignoring case and outer spaces, with
    // every character literal. page starts at 1; one outside the list gives the nearest page there is.
    Task<UserPage> PageAsync(string? search, int? page, int pageSize);

    // The names of the people with these ids.
    Task<IReadOnlyDictionary<Guid, string>> NamesAsync(IReadOnlyCollection<Guid> ids);

    Task<int> AdminCountAsync();

    Task<User?> FindAsync(Guid id);

    Task<int> PendingCountAsync();

    Task<bool> AnyAdminAsync();

    // Pending or Rejected → Approved.
    Task<AccountChange> ApproveAsync(Guid id, Guid? by);

    // Pending → Rejected.
    Task<AccountChange> RejectAsync(Guid id, Guid? by);

    // Approved → Rejected, and no longer admin. LastAdmin for the only admin.
    Task<AccountChange> RevokeAsync(Guid id, Guid? by);

    // An approved person who is not admin → admin.
    Task<AccountChange> MakeAdminAsync(Guid id, Guid? by);

    // Admin → not admin. LastAdmin for the only admin.
    Task<AccountChange> RemoveAdminAsync(Guid id, Guid? by);

    // The team directory's active: false (C4). Pending or Approved → Rejected and InactiveByDirectory, and no longer
    // admin. LastAdmin for the only admin. NotAllowed for a person already Rejected, who stays as they are.
    Task<AccountChange> TurnOffByDirectoryAsync(Guid id);

    // The team directory's active: true (C4). Pending, or Rejected by TurnOffByDirectoryAsync → Approved. NotAllowed for
    // anyone else, so a person an admin rejected or revoked stays rejected.
    Task<AccountChange> TurnOnByDirectoryAsync(Guid id);
}
