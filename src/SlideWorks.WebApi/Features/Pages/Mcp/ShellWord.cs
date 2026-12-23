namespace SlideWorks.WebApi.Features.Pages.Mcp;

// A file name or path as one word of a shell command: left as it is when a shell would read it so, else in single quotes.
// One that starts with a dash would be read as an option, so it is written as ./name.
public static class ShellWord
{
    public static string From(string value)
    {
        var word = value.StartsWith('-') ? $"./{value}" : value;
        var safe = word.Length > 0 && word.All(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '_' or '-' or '/');
        return safe ? word : $"'{word.Replace("'", "'\\''")}'";
    }
}
