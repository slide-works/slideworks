namespace SlideWorks.WebApi.Features.Images;

// The Markdown of one picture kind (contracts/pictures/<kind>.md), by the kind's name.
public interface IPictureTexts
{
    // Null when no text is embedded for the kind.
    string? TextOf(string kind);
}
