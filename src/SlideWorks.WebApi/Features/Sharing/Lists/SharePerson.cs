namespace SlideWorks.WebApi.Features.Sharing.Lists;

// One person on a share list, as stored: the email as ViewerEmails.Normalize writes it.
public sealed record SharePerson(string Email, DeckViewerAccess Access);
