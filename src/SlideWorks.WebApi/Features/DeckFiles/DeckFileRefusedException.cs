namespace SlideWorks.WebApi.Features.DeckFiles;

// Thrown by the deck file services when they refuse an action; the action has changed nothing. Status is the HTTP status,
// Error the code the client reads, and the message is the sentence the person sees. FileId is the file that already has the
// name, for file_name_taken only.
public sealed class DeckFileRefusedException(int status, string error, string message, string? fileId = null) : Exception(message)
{
    public int Status { get; } = status;

    public string Error { get; } = error;

    public string? FileId { get; } = fileId;
}
