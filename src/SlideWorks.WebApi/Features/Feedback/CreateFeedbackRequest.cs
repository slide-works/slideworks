using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.Feedback;

// The body of POST /api/decks/{id}/feedback: a top-level comment on a 1-based slide number.
public sealed record CreateFeedbackRequest([property: JsonRequired] int Slide, string? Body);
