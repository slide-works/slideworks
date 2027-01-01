using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using SlideWorks.WebApi.Infrastructure;

namespace SlideWorks.WebApi.Features.Backups;

// A body that isn't JSON, or has a value of the wrong kind, would get [ApiController]'s ProblemDetails. This runs before
// that filter (order -2000) and answers with the app's own error.
[AttributeUsage(AttributeTargets.Method)]
public sealed class BackupBodyErrorsAttribute : ActionFilterAttribute
{
    public const string BODY_INVALID = "body: expected JSON";

    private const int BEFORE_MODEL_STATE_INVALID_FILTER = -3000;

    public BackupBodyErrorsAttribute()
    {
        Order = BEFORE_MODEL_STATE_INVALID_FILTER;
    }

    public override void OnActionExecuting(ActionExecutingContext context)
    {
        if (!context.ModelState.IsValid)
        {
            context.Result = new BadRequestObjectResult(new ErrorResponse(BODY_INVALID));
        }
    }
}
