namespace SlideWorks.WebApi.Features.Sharing.Views;

// A team on a share list (C8). Access is "read" or "write". Gone means the directory deleted the team, so it gives nobody
// access until it comes back.
public sealed record SharingTeamView(string Id, string Name, string Access, int People, int PeopleWhenShared, bool Gone);
