using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using SlideWorks.WebApi.Features.Sharing;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Pages.Sharing;

// A sharing body that fails model binding, answered as { "error": "…" } naming the field, as the deck's PUT does. It runs
// before [ApiController]'s ProblemDetails filter (order -2000).
[AttributeUsage(AttributeTargets.Method)]
public sealed class PageSharingBodyErrorsAttribute : ActionFilterAttribute
{
    public const string BODY_INVALID = "body: expected JSON { level, people }";

    public const string LEVEL_INVALID = "level: must be \"private\", \"public\" or \"named\"";

    public const string TEAMS_INVALID = "teams: each entry needs id and access \"read\" or \"write\"";

    private const int BEFORE_MODEL_STATE_INVALID_FILTER = -3000;

    public PageSharingBodyErrorsAttribute()
    {
        Order = BEFORE_MODEL_STATE_INVALID_FILTER;
    }

    public override void OnActionExecuting(ActionExecutingContext context)
    {
        if (context.ModelState.IsValid)
        {
            return;
        }
        var errors = context.ModelState.Where(entry => entry.Value?.Errors.Count > 0).ToList();
        context.Result = new BadRequestObjectResult(new ErrorResponse(ErrorFor(errors)));
    }

    // A bad field is reported under its path ($.level, $.people[0].access) or, when a required one is missing, in the
    // message of the error at $.
    private static string ErrorFor(IReadOnlyList<KeyValuePair<string, ModelStateEntry?>> errors)
    {
        if (errors.Any(entry => entry.Key.Contains("$.teams", StringComparison.Ordinal)))
        {
            return TEAMS_INVALID;
        }
        if (errors.Any(entry => entry.Key.Contains("$.people", StringComparison.Ordinal)))
        {
            return SharingService.PEOPLE_INVALID;
        }
        if (errors.Any(entry => entry.Key.Contains("$.level", StringComparison.Ordinal)))
        {
            return LEVEL_INVALID;
        }
        return BODY_INVALID;
    }
}
