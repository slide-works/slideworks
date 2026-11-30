using System.Diagnostics.CodeAnalysis;

namespace SlideWorks.WebApi.Infrastructure;

// Text a person or a sign-in provider supplies and the accounts area stores. Postgres refuses a NUL (0x00) in a text column
// (SQLSTATE 22021) and SQLite keeps it, so it is taken out before the text is stored, which gives the same stored value on
// both. Other control characters are kept: the places that send a name out (mail subject and body) strip those themselves.
public static class FreeText
{
    [return: NotNullIfNotNull(nameof(text))]
    public static string? WithoutNul(string? text) => text is not null && text.Contains('\0') ? text.Replace("\0", string.Empty, StringComparison.Ordinal) : text;
}
