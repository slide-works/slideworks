using SlideWorks.WebApi.Features.Sharing.Views;

namespace SlideWorks.WebApi.Features.Sharing.Lists;

// A share list as the sharing views show it: people by email, teams by name.
public sealed record ShareListRows(IReadOnlyList<SharingPersonView> People, IReadOnlyList<SharingTeamView> Teams);
