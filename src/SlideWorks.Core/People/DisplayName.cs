using System.Globalization;

namespace SlideWorks.Core.People;

// The name of a person who was not asked to type one: what a sign-in or the team directory sends, else one made from
// their email. A name the person types on their profile is not read here.
public static class DisplayName
{
    public const int MAX_LENGTH = 100;

    private const char ZERO_WIDTH_JOINER = '\u200D';

    private const string NO_NAME = "User";

    // A sent name as it should be stored, or null when there is none to use: blank, over 100 characters, with control or
    // invisible formatting characters (the zero-width joiner stays, emoji need it), or an email address. A handle such as
    // "jordan.lee" comes back as "Jordan Lee".
    public static string? UsableName(string? value)
        => value is not null && IsValid(value.Trim()) && !IsAddress(value.Trim()) ? FromHandle(value) : null;

    // Dots become spaces and each word starts with a capital (the rest is left as it is). A value that already has a space
    // is a name someone wrote, so it is only trimmed.
    public static string FromHandle(string value)
    {
        var trimmed = value.Trim();
        if (trimmed.Any(char.IsWhiteSpace))
        {
            return trimmed;
        }

        var words = trimmed.Split('.', StringSplitOptions.RemoveEmptyEntries);
        return words.Length == 0
            ? trimmed
            : string.Join(' ', words.Select(word => char.ToUpperInvariant(word[0]) + word[1..]));
    }

    // The part of the email before the @, tidied: "jordan.lee@example.com" gives "Jordan Lee".
    public static string NameFromEmail(string email) => FromHandle(EmailPrefix(email));

    // The part of the email before the @ as it is, which is what a person who arrived without a name was called before
    // names were tidied. Control and invisible formatting characters are dropped and the rest is cut to the limit.
    public static string EmailPrefix(string email)
    {
        var at = email.IndexOf('@', StringComparison.Ordinal);
        var local = new string((at < 0 ? email : email[..at])
            .Where(c => !char.IsControl(c) && char.GetUnicodeCategory(c) != UnicodeCategory.Format)
            .ToArray());
        local = local.Length > MAX_LENGTH ? local[..MAX_LENGTH] : local;
        return IsValid(local.Trim()) ? local.Trim() : NO_NAME;
    }

    private static bool IsValid(string trimmed)
        => trimmed.Length is > 0 and <= MAX_LENGTH && !trimmed.Any(IsRefused);

    private static bool IsAddress(string trimmed)
        => trimmed.Contains('@', StringComparison.Ordinal) && !trimmed.Any(char.IsWhiteSpace);

    private static bool IsRefused(char c)
        => char.IsControl(c) || (c != ZERO_WIDTH_JOINER && char.GetUnicodeCategory(c) == UnicodeCategory.Format);
}
