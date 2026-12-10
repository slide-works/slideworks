using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Playbooks.Mcp;

// The address of a playbook in the app, absolute and without a token.
public static class PlaybookUrls
{
    public static string Editor(IPublicUrls urls, string id) => $"{urls.Base}/playbooks/{id}";
}
