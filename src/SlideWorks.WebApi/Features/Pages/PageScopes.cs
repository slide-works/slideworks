using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Pages;

public static class PageScopes
{
    // The query value as written: nothing means all. An unknown value is a BadRequestException, answered as the generic 400.
    public static PageScope Parse(string? value) => value switch
    {
        null or "" or "all" => PageScope.All,
        "yours" => PageScope.Yours,
        "shared" => PageScope.Shared,
        "public" => PageScope.Public,
        _ => throw new BadRequestException("The scope is all, yours, shared or public."),
    };
}
