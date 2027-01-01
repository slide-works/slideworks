using System.Text.Json.Serialization;
using SlideWorks.WebApi.Features.OpenResponses.Contracts;
using SlideWorks.WebApi.Features.Polls.Contracts;

namespace SlideWorks.WebApi.Features.QuickPolls.Contracts;

// What a quick poll action answers (C2, C11): the presenter's view, with its Quick set. Exactly one of the two is set:
// Open for a word cloud or short text, Poll for every other preset. The other is left off.
public sealed record QuickPollView(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] PollControlView? Poll = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] OpenResponseControlView? Open = null);
