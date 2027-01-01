using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using SlideWorks.WebApi.Features.DeckFiles.Contracts;

namespace SlideWorks.WebApi.Features.DeckFiles;

// Turns a DeckFileRefusedException into its status and { error, message }, with file when it has one.
[AttributeUsage(AttributeTargets.Class)]
public sealed class DeckFileErrorsAttribute : ExceptionFilterAttribute
{
    public override void OnException(ExceptionContext context)
    {
        if (context.Exception is not DeckFileRefusedException refused)
        {
            return;
        }
        context.Result = new ObjectResult(new DeckFileErrorResponse(refused.Error, refused.Message, refused.FileId)) { StatusCode = refused.Status };
        context.ExceptionHandled = true;
    }
}
