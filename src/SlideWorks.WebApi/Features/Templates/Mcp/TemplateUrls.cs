using SlideWorks.WebApi.Infrastructure.Identity;

namespace SlideWorks.WebApi.Features.Templates.Mcp;

// The addresses of a template's editor and of a layout's review page, absolute and without a token.
public static class TemplateUrls
{
    public static string Editor(IPublicUrls urls, string id) => $"{urls.Base}/templates/{id}/edit";

    public static string Layout(IPublicUrls urls, string id, string name) => $"{urls.Base}/templates/{id}/layouts/{name}";
}
