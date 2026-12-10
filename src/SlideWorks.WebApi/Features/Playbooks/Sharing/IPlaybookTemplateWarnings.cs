using SlideWorks.WebApi.Features.Playbooks.Data;
using SlideWorks.WebApi.Features.Playbooks.Views;
using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks.Sharing;

// Which of a playbook's listed viewers can't use the template it names (C2, D10), by the one usability rule, one viewer at
// a time. Null when the playbook is Private, names no template, or every viewer can use it. CanShareTemplate is true only
// when the caller owns the template and it is not archived (D23); the playbook service never changes template sharing, the
// client does that through the template's own sharing route.
public interface IPlaybookTemplateWarnings
{
    Task<PlaybookTemplateWarning?> ForAsync(ICurrentActor actor, PlaybookRecord playbook, IReadOnlyList<string> viewers);
}
