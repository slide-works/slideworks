namespace SlideWorks.WebApi.Features.TranslationEngine.Admin;

// The admin's changes to which model translates which languages (K9 writes). Each answers with the refreshed view, and
// refuses with BadRequestException, NotFoundException or ConflictException carrying K9's exact message. A pair's two
// codes come in either order and name one row.
public interface IAdminTranslationCommands
{
    Task<AdminTranslationsView> SetDefaultAsync(SetDefaultModelRequest request, CancellationToken cancellationToken);

    Task<AdminTranslationsView> AddPairAsync(AddPairRequest request, CancellationToken cancellationToken);

    Task<AdminTranslationsView> SetPairModelAsync(string a, string b, SetPairModelRequest request, CancellationToken cancellationToken);

    // Soft-deletes the live row (sets RemovedAt).
    Task<AdminTranslationsView> RemovePairAsync(string a, string b, CancellationToken cancellationToken);

    // Turns the caption debug switch on or off; the row is made on the first switch.
    Task<AdminTranslationsView> SetCaptionDebugAsync(SetCaptionDebugRequest request, CancellationToken cancellationToken);
}
