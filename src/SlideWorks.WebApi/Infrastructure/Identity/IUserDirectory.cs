using SlideWorks.WebApi.Features.Accounts;
using SlideWorks.WebApi.Infrastructure.Identity.Proxy;

namespace SlideWorks.WebApi.Infrastructure.Identity;

// Where people are stored. A person is keyed by their Google subject, and emails are kept lower-cased.
public interface IUserDirectory
{
    // The first admin's email. While no admin exists, a sign-in with this email (any case, spaces trimmed) is made an
    // approved admin. Once any admin exists it does nothing. Read on every upsert, so it can be set without a restart.
    const string ADMIN_EMAIL_SETTING = "SLIDEWORKS_ADMIN_EMAIL";

    // Creates the person on first sign-in as Pending. On later ones it updates their email and Google picture, and their
    // name only while they have not set one themselves (User.NameSetByPerson). It never touches the other profile fields,
    // and never changes Access or IsAdmin, except for the ADMIN_EMAIL_SETTING bootstrap. A subject's first sign-in with the email of a
    // person the team directory made, who has no Google subject yet, becomes that person. Otherwise throws EmailLinkedException
    // when the email belongs to a person with another Google subject or none. Call it only with a verified email.
    Task<User> UpsertAsync(string googleSubject, string email, string name, string? pictureUrl);

    // Case-insensitive.
    Task<User?> FindByEmailAsync(string email);

    // Finds or creates the person by email for a proxy identity. A new person is Approved with no Google subject.
    Task<ProxyAccount> AdoptByEmailAsync(string email, string? name);

    // For a person who doesn't sign in with Google (the review account, TestAccountStartup): creates them Approved and not
    // admin when the email is new, approves them when Pending, and leaves anyone else as they are, so a person an admin
    // rejected or revoked stays rejected. A person created here gets a stand-in Google subject, and a Google sign-in
    // with their email is refused as linked to another account.
    Task<User> FindOrCreateApprovedAsync(string email, string name);
}
