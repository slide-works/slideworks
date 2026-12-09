using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using SlideWorks.WebApi.Features.Playbooks.Views;

namespace SlideWorks.WebApi.Features.Playbooks;

// On the playbook controllers: a PlaybookRefusedException becomes 400 with a PlaybookErrorResponse, or 409 with the same
// body when its code is revision_stale. Never a ConflictException. Every other exception is left to
// ApiExceptionFilterAttribute.
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class PlaybookErrorsAttribute : ExceptionFilterAttribute
{
    public override void OnException(ExceptionContext context)
    {
        if (context.Exception is not PlaybookRefusedException refused)
        {
            return;
        }
        context.Result = new ObjectResult(new PlaybookErrorResponse(refused.Code, refused.Field, refused.Message))
        {
            StatusCode = refused.Code == PlaybookErrorCodes.REVISION_STALE ? StatusCodes.Status409Conflict : StatusCodes.Status400BadRequest,
        };
        context.ExceptionHandled = true;
    }
}
