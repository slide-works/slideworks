namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// The measure of a font, whose bytes are in the blob store.
public sealed record FontWork(string BlobKey) : DrawWork(DrawLane.Other);
