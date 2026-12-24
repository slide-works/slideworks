using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Playbooks.Sharing;

// A body that fails model binding answers { "error": "…" } naming the field, not [ApiController]'s ProblemDetails. So this
// runs before that filter (order -2000).
[AttributeUsage(AttributeTargets.Method)]
public sealed class PlaybookSharingBodyErrorsAttribute : ActionFilterAttribute
{
    public const string BODY_INVALID = "body: expected JSON { level, people }";

    public const string LEVEL_INVALID = "level: must be \"private\", \"public\" or \"named\"";

    public const string EVERYONE_INVALID = "everyone: must be \"read\" or \"write\"";

    public const string TEAMS_INVALID = "teams: must be a list of { id, access } with access \"read\" or \"write\"";

    private const int BEFORE_MODEL_STATE_INVALID_FILTER = -3000;

    // By the JSON path binding reports, such as $.people[0].access.
    private static readonly (string Path, string Error)[] FIELDS =
    [
        ("$.people", SharingService.PEOPLE_INVALID),
        ("$.teams", TEAMS_INVALID),
        ("$.everyone", EVERYONE_INVALID),
        ("$.level", LEVEL_INVALID),
    ];

    public PlaybookSharingBodyErrorsAttribute()
    {
        Order = BEFORE_MODEL_STATE_INVALID_FILTER;
    }

    public override void OnActionExecuting(ActionExecutingContext context)
    {
        if (context.ModelState.IsValid)
        {
            return;
        }
        var paths = context.ModelState.Where(entry => entry.Value?.Errors.Count > 0).Select(entry => entry.Key).ToList();
        var error = FIELDS.Where(field => paths.Any(path => path.StartsWith(field.Path, StringComparison.OrdinalIgnoreCase)))
            .Select(field => field.Error)
            .FirstOrDefault(BODY_INVALID);
        context.Result = new BadRequestObjectResult(new ErrorResponse(error));
    }
}
