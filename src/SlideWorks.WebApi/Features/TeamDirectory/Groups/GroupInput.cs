using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Features.TeamDirectory.Data;
using SlideWorks.WebApi.Features.TeamDirectory.Listener;

namespace SlideWorks.WebApi.Features.TeamDirectory.Groups;

// What a request may send for a group. Every refusal is a 400 invalidValue that never quotes what was sent.
public static class GroupInput
{
    public const int MEMBERS_MAX = 5000;

    // Trimmed, which is the only change ever made to a name.
    public static string Name(string? name)
    {
        var trimmed = name?.Trim() ?? "";
        return Fits(trimmed, DirectoryGroup.NAME_MAX)
            ? trimmed
            : throw Invalid($"displayName must be 1 to {DirectoryGroup.NAME_MAX} characters.");
    }

    // Kept exactly as sent.
    public static string ExternalId(string? externalId)
        => externalId is not null && Fits(externalId, DirectoryGroup.EXTERNAL_ID_MAX)
            ? externalId
            : throw Invalid($"externalId is required, and must be 1 to {DirectoryGroup.EXTERNAL_ID_MAX} characters.");

    // The emails as stored, each once. No list at all is an empty one.
    public static IReadOnlyCollection<string> Members(IReadOnlyList<GroupMemberValue?>? members)
    {
        var emails = new HashSet<string>(StringComparer.Ordinal);
        foreach (var (position, member) in (members ?? []).Index())
        {
            var email = member?.Value?.Trim() ?? "";
            if (!ViewerEmails.IsEmail(email) || email.Any(char.IsControl))
            {
                throw Invalid($"Member {position + 1} isn't a full email address.");
            }
            emails.Add(ViewerEmails.Normalize(email));
        }
        return emails;
    }

    public static ScimException Invalid(string detail) => new(StatusCodes.Status400BadRequest, detail, "invalidValue");

    // Counted in characters, as the columns are. Neither database stores a NUL.
    private static bool Fits(string value, int max)
        => !value.Contains('\0') && value.EnumerateRunes().Count() is var length && length > 0 && length <= max;
}
