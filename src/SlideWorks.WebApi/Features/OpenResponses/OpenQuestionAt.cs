using SlideWorks.Core.OpenResponses;

namespace SlideWorks.WebApi.Features.OpenResponses;

// A word cloud or open question and who owns it: SlideId for a slide's own, QuickPollId for a quick poll's. Slide is the
// 1-based number it was looked up by. SlotsJson is the slide's or the quick poll's. ResponseId is its open-response record,
// null until it has one.
public sealed record OpenQuestionAt(OpenResponseKind Kind, string SlotsJson, int Slide, Guid? SlideId, Guid? QuickPollId, Guid? ResponseId);
