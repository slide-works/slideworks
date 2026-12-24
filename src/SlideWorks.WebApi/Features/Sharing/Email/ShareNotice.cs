namespace SlideWorks.WebApi.Features.Sharing.Email;

// The people newly added to a deck, playbook or page by one share: who shared what, and whom to tell (normalised emails).
// No access level: the email never says it (C8).
public sealed record ShareNotice(ShareKind Kind, string ItemId, Guid SharerId, IReadOnlyList<string> Added);
