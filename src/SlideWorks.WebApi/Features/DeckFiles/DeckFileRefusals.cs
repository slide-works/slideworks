namespace SlideWorks.WebApi.Features.DeckFiles;

// Every refusal about a deck's files, with its status, its code and the sentence the person sees.
public static class DeckFileRefusals
{
    public static DeckFileRefusedException NotEditor()
        => new(StatusCodes.Status403Forbidden, "not_editor", "You can view this deck, but not change its files.");

    public static DeckFileRefusedException NameInvalid()
        => new(StatusCodes.Status400BadRequest, "file_name_invalid", "That file name can't be used.");

    public static DeckFileRefusedException Empty()
        => new(StatusCodes.Status400BadRequest, "file_empty", "That file is empty.");

    public static DeckFileRefusedException NoteTooLong()
        => new(StatusCodes.Status400BadRequest, "note_too_long", "A note can be 300 characters long.");

    public static DeckFileRefusedException SlideUnknown()
        => new(StatusCodes.Status400BadRequest, "slide_unknown", "That slide is no longer in the deck.");

    public static DeckFileRefusedException FileNotFound()
        => new(StatusCodes.Status404NotFound, "file_not_found", "That file is no longer in this deck.");

    public static DeckFileRefusedException VersionNotFound()
        => new(StatusCodes.Status404NotFound, "version_not_found", "That version isn't there.");

    // Name and file are those of the file that already has the name.
    public static DeckFileRefusedException NameTaken(string name, string fileId)
        => new(StatusCodes.Status409Conflict, "file_name_taken", $"This deck already has {name}.", fileId);

    public static DeckFileRefusedException Full()
        => new(StatusCodes.Status409Conflict, "files_full", "This deck has 20 files, which is the most it can hold. Remove one first.");

    public static DeckFileRefusedException NotLive()
        => new(StatusCodes.Status409Conflict, "not_live", "Start the live session first. Nobody has joined yet.");

    public static DeckFileRefusedException NotForAudience()
        => new(StatusCodes.Status409Conflict, "not_for_audience", "That file is for presenters only.");

    public static DeckFileRefusedException TooLarge()
        => new(StatusCodes.Status413PayloadTooLarge, "file_too_large", "That file is over 50 MB. Link to it from a slide instead.");

    // An upload or download address that is malformed, expired, used or refused: one answer, so it tells nothing apart.
    public static DeckFileRefusedException AddressGone()
        => new(StatusCodes.Status404NotFound, "address_gone", "This address has expired or was already used. Ask for a new one.");
}
