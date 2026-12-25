namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// What a waiter reads of its row. Result* are set once it is done, ErrorKind and Error once it has failed. For a
// rendering failure Error is RenderingFailedException.Reason, never its Message.
public sealed record DrawJobState(DrawState State, string? ResultKey, string? ResultJson, DrawErrorKind? ErrorKind, string? Error);
