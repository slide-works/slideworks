using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using SlideWorks.WebApi.Data;

namespace SlideWorks.WebApi.Features.TranslationEngine.Settings;

[RegisterPerRequest(For = typeof(ICaptionDebug))]
public sealed class CaptionDebug(AppDbContext db) : ICaptionDebug
{
    public Task<bool> IsOnAsync(CancellationToken cancellationToken)
        => db.TranslationDebugSettings.AsNoTracking().Select(row => row.CaptionDebug).SingleOrDefaultAsync(cancellationToken);
}
