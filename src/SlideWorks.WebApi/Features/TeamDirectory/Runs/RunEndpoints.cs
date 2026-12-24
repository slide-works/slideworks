using SlideWorks.WebApi.Features.TeamDirectory.Listener;

namespace SlideWorks.WebApi.Features.TeamDirectory.Runs;

// /SyncRuns (C5) on the local listener. The routes are relative to /scim/v2.
public static class RunEndpoints
{
    private const string NOT_RUNNING = "That run isn't running: it has finished, or there is no run with that id.";

    public static void Map(IEndpointRouteBuilder routes)
        => routes.MapPost("/SyncRuns", async context =>
        {
            var report = await ScimJson.ReadAsync<SyncRunReport>(context.Request.Body, context.RequestAborted);
            var outcome = SyncOutcome.From(report);
            var runs = context.RequestServices.GetRequiredService<SyncRunStore>();
            if (report.Id is not { } id)
            {
                await runs.AddFinishedAsync(outcome);
            }
            else if (!await runs.FinishAsync(id, outcome))
            {
                throw new ScimException(StatusCodes.Status409Conflict, NOT_RUNNING);
            }
            context.Response.StatusCode = StatusCodes.Status204NoContent;
        });
}
