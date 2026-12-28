using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.QuickPolls.Contracts;

// Where a quick poll's "Save as slide" stands (C3, C9): not saved, waiting for the talk to end, or a slide of the deck.
[JsonConverter(typeof(JsonStringEnumConverter<QuickSaved>))]
public enum QuickSaved
{
    [JsonStringEnumMemberName("none")]
    None,

    [JsonStringEnumMemberName("waiting")]
    Waiting,

    [JsonStringEnumMemberName("slide")]
    Slide,
}
