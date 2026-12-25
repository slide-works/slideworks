namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// A row this node holds under LeaseId. HandedBack: a browser has already failed on it.
public sealed record ClaimedJob(long Id, Guid LeaseId, DrawWork Work, bool HandedBack);
