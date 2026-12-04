namespace SlideWorks.WebApi.Features.TranslationEngine;

// Whether the admin's caption debug switch is on (the TranslationDebugSettings row; no row is off). Read for every
// translated caption, so a change applies to the next sentence.
public interface ICaptionDebug
{
    Task<bool> IsOnAsync(CancellationToken cancellationToken);
}
