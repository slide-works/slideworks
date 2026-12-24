using SlideWorks.WebApi.Features.Accounts;

namespace SlideWorks.WebApi.Features.TeamDirectory.Users;

// The User resource (C4). userName and the one email are both the person's email.
public sealed record ScimUser(
    IReadOnlyList<string> Schemas,
    string Id,
    string UserName,
    string DisplayName,
    IReadOnlyList<ScimUserEmail> Emails,
    bool Active,
    ScimUserMeta Meta)
{
    private const string SCHEMA = "urn:ietf:params:scim:schemas:core:2.0:User";

    public static ScimUser From(User user, string baseUrl)
        => new(
            [SCHEMA],
            user.Id.ToString(),
            user.Email,
            user.Name,
            [new ScimUserEmail(user.Email)],
            user.Access == UserAccess.Approved,
            new ScimUserMeta("User", user.CreatedAt.UtcDateTime, (user.AccessChangedAt ?? user.CreatedAt).UtcDateTime, $"{baseUrl}/Users/{user.Id}"));
}
