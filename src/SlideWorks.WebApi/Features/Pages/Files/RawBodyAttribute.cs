using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.ModelBinding;

namespace SlideWorks.WebApi.Features.Pages.Files;

// For an action whose body is the file itself, whatever its Content-Type says: model binding must not read it as a form
// (curl --data-binary sends application/x-www-form-urlencoded).
[AttributeUsage(AttributeTargets.Method)]
public sealed class RawBodyAttribute : Attribute, IResourceFilter
{
    public void OnResourceExecuting(ResourceExecutingContext context)
    {
        var form = context.ValueProviderFactories
            .Where(f => f is FormValueProviderFactory or FormFileValueProviderFactory or JQueryFormValueProviderFactory)
            .ToList();
        form.ForEach(f => context.ValueProviderFactories.Remove(f));
    }

    public void OnResourceExecuted(ResourceExecutedContext context)
    {
        // Nothing to put back: the factories are a copy made for this request.
    }
}
