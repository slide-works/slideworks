using SlideWorks.WebApi.Features.TeamDirectory.Listener;

namespace SlideWorks.WebApi.Features.TeamDirectory.Groups;

// /Groups (C3) on the local listener. The routes are relative to /scim/v2.
public static class GroupEndpoints
{
    private const string COLLECTION = "/Groups";

    private const string ITEM = COLLECTION + "/{id}";

    public static void Map(IEndpointRouteBuilder routes)
    {
        routes.MapGet(COLLECTION, context => ListAsync(context.Request, context.Response, context.RequestServices));
        routes.MapGet(ITEM, context => GetAsync(context.Request, context.Response, context.RequestServices));
        routes.MapPost(COLLECTION, context => PostAsync(context.Request, context.Response, context.RequestServices));
        routes.MapPut(ITEM, context => PutAsync(context.Request, context.Response, context.RequestServices));
        routes.MapPatch(ITEM, context => PatchAsync(context.Request, context.Response, context.RequestServices));
        routes.MapDelete(ITEM, context => DeleteAsync(context.Request, context.Response, context.RequestServices));
    }

    private static async Task ListAsync(HttpRequest request, HttpResponse response, IServiceProvider services)
    {
        var filter = ScimFilter.From(request.Query, GroupStore.DISPLAY_NAME, GroupStore.EXTERNAL_ID);
        var list = await Store(services).ListAsync(filter, ScimPaging.From(request.Query), WithMembers(request), Collection(request));
        await ScimJson.WriteAsync(response, list);
    }

    private static async Task GetAsync(HttpRequest request, HttpResponse response, IServiceProvider services)
        => await ScimJson.WriteAsync(response, await Store(services).GetAsync(Id(request), WithMembers(request), Collection(request)));

    private static async Task PostAsync(HttpRequest request, HttpResponse response, IServiceProvider services)
    {
        var sent = await ReadAsync<GroupRequest>(request);
        var group = await Store(services).CreateAsync(
            GroupInput.ExternalId(sent.ExternalId), GroupInput.Name(sent.DisplayName), GroupInput.Members(sent.Members), Collection(request));
        response.Headers.Location = group.Meta.Location;
        await ScimJson.WriteAsync(response, group, StatusCodes.Status201Created);
    }

    private static async Task PutAsync(HttpRequest request, HttpResponse response, IServiceProvider services)
    {
        var sent = await ReadAsync<GroupRequest>(request);
        var name = GroupInput.Name(sent.DisplayName);
        var members = GroupInput.Members(sent.Members);
        var group = await Store(services).ChangeAsync(Id(request), sent.ExternalId, draft => draft.Replace(name, members), Collection(request));
        await ScimJson.WriteAsync(response, group);
    }

    private static async Task PatchAsync(HttpRequest request, HttpResponse response, IServiceProvider services)
    {
        var edits = GroupPatch.From(await ReadAsync<GroupPatchRequest>(request));
        var group = await Store(services).ChangeAsync(Id(request), externalId: null, draft =>
        {
            foreach (var edit in edits)
            {
                edit(draft);
            }
        }, Collection(request));
        await ScimJson.WriteAsync(response, group);
    }

    private static async Task DeleteAsync(HttpRequest request, HttpResponse response, IServiceProvider services)
    {
        await Store(services).DeleteAsync(Id(request));
        response.StatusCode = StatusCodes.Status204NoContent;
    }

    private static GroupStore Store(IServiceProvider services) => services.GetRequiredService<GroupStore>();

    private static Task<T> ReadAsync<T>(HttpRequest request) => ScimJson.ReadAsync<T>(request.Body, request.HttpContext.RequestAborted);

    private static string Id(HttpRequest request) => (string)request.RouteValues["id"]!;

    // The address of /Groups as the caller reached it, for Location and meta.location.
    private static string Collection(HttpRequest request) => $"{request.Scheme}://{request.Host}{DirectoryListener.BASE_PATH}{COLLECTION}";

    private static bool WithMembers(HttpRequest request)
        => !request.Query["excludedAttributes"].ToString()
            .Split(',', StringSplitOptions.TrimEntries)
            .Contains("members", StringComparer.OrdinalIgnoreCase);
}
