using System.Text.Json.Serialization;
namespace SlideWorks.WebApi.Features.DeckFiles.Contracts;

// A refusal about a deck's files. Message is the sentence the person sees. File is the file that already has the name, for
// file_name_taken only.
public sealed record DeckFileErrorResponse(
    string Error,
    string Message,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? File = null);
