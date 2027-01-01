using SlideWorks.Core.OpenResponses;

namespace SlideWorks.WebApi.Features.OpenResponses.Data;

// The open-response record of a word-cloud or open-text slide (SW-8 D1), one per slide, or of a quick poll that asks for
// words or a short text (SW-619 C11), one per quick poll. Exactly one of SlideId and QuickPollId is set. The foreign keys
// are Restrict, and a slide is soft-deleted (DeletedAt), so deleting the slide or changing its layout keeps the rows and is
// not blocked (D12).
public class OpenResponse
{
    public Guid Id { get; set; }
    public required string DeckId { get; set; }
    public Guid? SlideId { get; set; }
    public Guid? QuickPollId { get; set; }
    public OpenResponseKind Kind { get; set; }
}
