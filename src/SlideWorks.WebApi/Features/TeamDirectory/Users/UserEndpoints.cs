using SlideWorks.WebApi.Features.TeamDirectory.Listener;

namespace SlideWorks.WebApi.Features.TeamDirectory.Users;

// /Users (C4) on the local listener. The routes are relative to /scim/v2.
public static class UserEndpoints
{
    private const string NEVER_DELETED = "SlideWorks never deletes a person. Set active to false instead.";

    private const string COLLECTION = "/Users";

    private const string ITEM = COLLECTION + "/{id}";

    public static void Map(IEndpointRouteBuilder routes)
    {
        routes.MapGet(COLLECTION, context => ListAsync(context.Request, context.Response, context.RequestServices));
        routes.MapGet(ITEM, context => GetAsync(context.Request, context.Response, context.RequestServices));
        routes.MapPost(COLLECTION, context => PostAsync(context.Request, context.Response, context.RequestServices));
        routes.MapPut(ITEM, context => PutAsync(context.Request, context.Response, context.RequestServices));
        routes.MapPatch(ITEM, context => PatchAsync(context.Request, context.Response, context.RequestServices));
        routes.MapDelete(ITEM, _ => throw new ScimException(StatusCodes.Status405MethodNotAllowed, NEVER_DELETED));
    }

    private static async Task ListAsync(HttpRequest request, HttpResponse response, IServiceProvider services)
    {
        var filter = ScimFilter.From(request.Query, "userName");
        var list = await Users(services).ListAsync(filter, ScimPaging.From(request.Query), BaseUrl(request), request.HttpContext.RequestAborted);
        await ScimJson.WriteAsync(response, list);
    }

    private static async Task GetAsync(HttpRequest request, HttpResponse response, IServiceProvider services)
        => await ScimJson.WriteAsync(response, await Users(services).GetAsync(Id(request), BaseUrl(request)));

    private static async Task PostAsync(HttpRequest request, HttpResponse response, IServiceProvider services)
    {
        var user = await Users(services).CreateAsync(await ReadAsync<ScimUserBody>(request), BaseUrl(request));
        response.Headers.Location = user.Meta.Location;
        await ScimJson.WriteAsync(response, user, StatusCodes.Status201Created);
    }

    private static async Task PutAsync(HttpRequest request, HttpResponse response, IServiceProvider services)
    {
        var id = Id(request);
        var user = await Users(services).ReplaceAsync(id, await ReadAsync<ScimUserBody>(request), BaseUrl(request));
        await ScimJson.WriteAsync(response, user);
    }

    private static async Task PatchAsync(HttpRequest request, HttpResponse response, IServiceProvider services)
    {
        var id = Id(request);
        var user = await Users(services).PatchAsync(id, await ReadAsync<ScimPatchBody>(request), BaseUrl(request));
        await ScimJson.WriteAsync(response, user);
    }

    private static ScimUsers Users(IServiceProvider services) => services.GetRequiredService<ScimUsers>();

    private static Task<T> ReadAsync<T>(HttpRequest request) => ScimJson.ReadAsync<T>(request.Body, request.HttpContext.RequestAborted);

    private static Guid Id(HttpRequest request)
        => Guid.TryParse(request.RouteValues["id"] as string, out var id) ? id : throw ScimUsers.NotFound();

    // Where the caller reached the listener, which is where it reaches a person again.
    private static string BaseUrl(HttpRequest request) => $"{request.Scheme}://{request.Host}{DirectoryListener.BASE_PATH}";
}
