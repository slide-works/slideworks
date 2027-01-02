namespace SlideWorks.WebApi.Realtime;

// A file the room has, as a phone gets it (SW-569 C10). Here means it goes with the slide on screen. Never a note.
public sealed record AudienceFile(string Id, string Name, string Kind, string Size, bool Here);
