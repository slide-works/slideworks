namespace SlideWorks.WebApi.Features.DeckFiles;

// The limits of a deck's files. Versions have no limit.
public static class DeckFileLimits
{
    public const long BYTES_MAX = 50L * 1024 * 1024;

    public const int FILES_MAX = 20;

    public const int NAME_MAX = 120;

    public const int NOTE_MAX = 300;
}
