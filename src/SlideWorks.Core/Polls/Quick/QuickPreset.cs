using System.Text.Json.Serialization;

namespace SlideWorks.Core.Polls.Quick;

// The ready-made questions a presenter can ask the room mid-talk (SW-619 C1). On the wire they are camel case, such as
// "yesNo".
[JsonConverter(typeof(JsonStringEnumConverter<QuickPreset>))]
public enum QuickPreset
{
    [JsonStringEnumMemberName("yesNo")]
    YesNo,

    [JsonStringEnumMemberName("yesNoNotSure")]
    YesNoNotSure,

    [JsonStringEnumMemberName("agree")]
    Agree,

    [JsonStringEnumMemberName("rating")]
    Rating,

    [JsonStringEnumMemberName("abcd")]
    Abcd,

    [JsonStringEnumMemberName("number")]
    Number,

    [JsonStringEnumMemberName("cloud")]
    Cloud,

    [JsonStringEnumMemberName("text")]
    Text,
}
