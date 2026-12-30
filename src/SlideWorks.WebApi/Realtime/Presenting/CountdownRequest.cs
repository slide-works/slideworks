namespace SlideWorks.WebApi.Realtime.Presenting;

// SetCountdown's argument (SW-614 C4). Key is the slide the button was for.
public sealed record CountdownRequest(CountdownCommand Command, string Key);
