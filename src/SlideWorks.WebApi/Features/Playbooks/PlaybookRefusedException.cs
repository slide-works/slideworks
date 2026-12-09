namespace SlideWorks.WebApi.Features.Playbooks;

// Thrown by the playbook services when they refuse an action; the action has changed nothing. Code is one of
// PlaybookErrorCodes, Field the playbook field the refusal is about (null when it is about the whole playbook), and the
// message is the text the person sees. PlaybookErrorsAttribute answers it as 400, or 409 for revision_stale;
// McpToolErrors.Run reports it as a tool error.
public sealed class PlaybookRefusedException(string code, string? field, string message) : Exception(message)
{
    public string Code { get; } = code;

    public string? Field { get; } = field;
}
