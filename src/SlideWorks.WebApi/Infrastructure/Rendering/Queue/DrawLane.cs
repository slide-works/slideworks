namespace SlideWorks.WebApi.Infrastructure.Rendering.Queue;

// Each node draws at most one drawing of each lane at a time.
public enum DrawLane
{
    // Deck slides, page slides and pictures.
    Preview,

    // Share cards, PDFs and fonts.
    Other,
}
