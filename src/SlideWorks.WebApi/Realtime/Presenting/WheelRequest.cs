using System.Text.Json.Serialization;
using SlideWorks.Core.Wheels;

namespace SlideWorks.WebApi.Realtime.Presenting;

// SetWheel's argument (SW-623 C4). Key is the wheel the button was for, and Index the entry TakeOff and PutBack are for.
// Command is required, so that a request without one never reads as the first of them, a spin.
public sealed record WheelRequest(
    [property: JsonRequired, JsonConverter(typeof(WheelCommandConverter))] WheelCommand Command,
    string Key,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Index = null);
