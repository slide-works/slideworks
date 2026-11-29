using System.Text.Json.Serialization;

namespace SlideWorks.WebApi.Features.LiveSpeech.SpeechModels;

// What a speech model does on the phone: Stt turns speech into text, Vad finds where speech starts and stops (L4). On the wire it is "stt" or "vad".
[JsonConverter(typeof(JsonStringEnumConverter<SpeechModelPurpose>))]
public enum SpeechModelPurpose
{
    [JsonStringEnumMemberName("stt")]
    Stt,
    [JsonStringEnumMemberName("vad")]
    Vad,
}
