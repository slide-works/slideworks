namespace SlideWorks.WebApi.Features.Sharing.Views;

// How many people and teams an item is shared with, for its owner. Teams the directory deleted aren't counted.
public sealed record SharingCounts(int People, int Teams);
